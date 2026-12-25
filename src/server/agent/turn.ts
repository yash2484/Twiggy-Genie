import { randomUUID } from "node:crypto";
import {
  APICallError,
  hasToolCall,
  isStepCount,
  RetryError,
  type SystemModelMessage,
  streamText,
  tool,
} from "ai";
import { z } from "zod";
import type { StepData, SuggestedDish, TurnMetrics } from "@/contract/chat";
import { CommerceError } from "@/contract/errors";
import { plainText } from "@/contract/text";
import {
  type Cart,
  type Dish,
  type Order,
  type Quote,
  type Restaurant,
  type ToolInput,
  type ToolName,
  type ToolOutput,
  toolContract,
} from "@/contract/tools";
import { holdsAllergy } from "@/domain/allergens";
import { allergyInNote, coversNote } from "@/domain/allergy-note";
import { cartVersion, orderSinceQuote } from "../commerce";
import type { Db } from "../db/client";
import type { OpenQuestion } from "../db/schema";
import { logUnexpected } from "../errors";
import { addAllergens, findProfile } from "../identity/profiles";
import { asksToCancel } from "./cancel-request";
import { type Approval, readApproval, readReply, readStartAgain } from "./consent";
import { describeCall, describeOutcome } from "./describe";
import { DishRefs, type KnownDishes, refsIn } from "./dish-refs";
import { describeSituation, RULES } from "./instructions";
import { readLimits, type StatedLimits, withinLimits } from "./limits";
import { LINES, type Lines, readLanguage } from "./lines";
import { listNotes, saveNote, usualDishes } from "./memory";
import { issueView, refusalView, resultView } from "./model-view";
import type { GenieModel } from "./models";
import {
  type CartEdit,
  dishesAsked,
  findDishes,
  overruns,
  PendingEdits,
  type PendingQuestion,
  type Said,
  Wording,
  withoutPermissions,
} from "./pending";
import { type GenieChunk, ReplyWriter } from "./reply-writer";
import { raisedLimit } from "./stated-limit";
import { closeTurn, type OpenTurn, releaseModelTurn, reserveModelTurn } from "./store";
import type { CallOptions, Toolbox, ToolResult } from "./toolbox";
import type { weatherIn } from "./weather";

export interface TurnDeps {
  db: Db;
  toolbox: Toolbox;
  models: GenieModel[];
  limits: { user: number; total: number };
  now: () => Date;
  weatherIn?: typeof weatherIn;
  signal?: AbortSignal;
}

/** `Omit` on its own would flatten the union. */
type Unasked<T> = T extends unknown ? Omit<T, "askedIn"> : never;
type Question = Unasked<OpenQuestion>;

/** The tools come before this in a request, so the cache mark covers both. */
const CACHED_RULES: SystemModelMessage = {
  role: "system",
  content: RULES,
  providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
};
const MAX_STEPS = 8;
/** A reply is three sentences. The rest is room to think, and a ceiling on what a step can cost. */
const MAX_OUTPUT_TOKENS = 8_000;
const MAX_CARDS = 5;
const MAX_EARLIER_STEPS = 12;
/** The app takes these steps itself, so they would only puzzle the model. */
const HOST_STEPS = new Set<StepData["tool"]>(["view_cart", "preview_order", "place_order"]);
/** The provider refused the call before running the model, so nothing was billed. */
function wasTurnedAway(error: unknown): boolean {
  const last = RetryError.isInstance(error) ? error.lastError : error;
  return APICallError.isInstance(last) && last.statusCode !== 200;
}

/** The commands Genie's model may give. What it is refused matters more than what it gets. */
const modelCartEdit = toolContract.add_to_cart.input.omit({
  replace_cart: true,
  allow_over_budget: true,
  max_price: true,
});

/** Every piece of text in a tool call, whatever shape the model gave it. */
function textsIn(input: unknown): string[] {
  if (typeof input === "string") return input.trim() ? [input] : [];
  if (typeof input !== "object" || input === null) return [];
  return Object.values(input).flatMap(textsIn);
}

/** The allergies a call names, even one the tool refused. Empty when nobody can tell. */
function allergiesIn(input: unknown): string[] {
  // Input that is still text was not JSON, so its end may be missing.
  if (typeof input !== "object" || input === null) return [];
  return textsIn("allergens" in input ? input.allergens : input);
}

const ALLERGY_STEP = { tool: "add_allergy", label: "Updated your allergies" } as const;
/** What the model hears when a tool breaks, as opposed to being refused. */
const TOOL_BROKE =
  "That failed on our side, and it may not have happened. Do not say that it was done.";

/**
 * One message in, one reply out.
 *
 * The rule everything here serves: a "yes" answers only the last question Genie asked, and only
 * this code can ask to spend money or act on the answer. The model picks food. It never sees a
 * confirmation id, never gets `place_order`, and cannot lift a budget or empty a ticket.
 */
export async function takeTurn(
  turn: OpenTurn,
  deps: TurnDeps,
  write: (chunk: GenieChunk) => void,
): Promise<void> {
  const messageId = randomUUID();
  // The browser's clock may be wrong, so the chat learns from here when it began.
  const at = turn.history.at(-1)?.at.toISOString();
  write({ type: "start", messageId, messageMetadata: { at, unfinished: true } });
  const run = new Turn(turn, deps, new ReplyWriter(write));
  const question = await run.answer();
  // A browser that left may still show the start of this reply, but not the question it ends on. Under
  // another id, a yes from there answers nothing until the whole reply has been loaded.
  const id = deps.signal?.aborted ? randomUUID() : messageId;
  const store = () =>
    closeTurn(deps.db, turn, {
      id,
      parts: run.reply.parts,
      modelText: run.reply.modelText.trim(),
      question: question && { ...question, askedIn: id },
    });
  try {
    await store().catch(store);
  } catch (error) {
    // The user has the reply, and an order in it is real. Only the question may be lost.
    logUnexpected("storing a Genie reply", error);
    if (question) run.doubtQuestion();
  }
  write({ type: "finish", messageMetadata: { metrics: run.metrics(), unfinished: false } });
}

class Turn {
  readonly #lines: Lines;
  readonly #language: "english" | "hinglish";
  readonly #startedAt = performance.now();
  readonly #usage = {
    model: null as string | null,
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    output: 0,
    calls: 0,
  };

  readonly #cards = new Map<string, SuggestedDish>();
  readonly #known: KnownDishes = new Map();
  #mentioned: ReadonlySet<string> = new Set();
  #cart: Cart | null = null;
  #cartChanged = false;
  #offerRequested = false;
  #clarification: { question: string; options: string[] } | null = null;
  /** What the model tried to save as an allergy, in its words, whether or not the call was any good. */
  readonly #allergiesHeard: string[] = [];
  /** Allergies the model tried to pass off as a note about taste, which would refuse no dish. */
  readonly #allergyNotes: string[] = [];
  /** Calls to save an allergy that never said which one: cut off, empty or garbled. */
  readonly #unreadAllergyCalls = new Set<string>();
  #limits: StatedLimits = { meal: null, dish: null, unread: false };
  /** Edits that only the user can allow. */
  readonly #pending = new PendingEdits();
  /** What this message said yes to before it asked for more, and what the reply says about it. */
  #agreed: { edits: CartEdit[]; told: string } | null = null;
  /** Model tools can arrive in parallel. Running them in order keeps the ticket's story straight. */
  #queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly turn: OpenTurn,
    private readonly deps: TurnDeps,
    readonly reply: ReplyWriter,
  ) {
    const said = turn.history.filter((message) => message.role === "user").map((m) => m.text);
    this.#language = readLanguage(said.reverse());
    this.#lines = LINES[this.#language];
  }

  metrics(): TurnMetrics {
    return {
      model: this.#usage.model,
      input_tokens: this.#usage.input,
      cache_read_tokens: this.#usage.cacheRead,
      cache_write_tokens: this.#usage.cacheWrite,
      output_tokens: this.#usage.output,
      tool_calls: this.#usage.calls,
      ms: Math.round(performance.now() - this.#startedAt),
    };
  }

  doubtQuestion(): void {
    this.reply.say(this.#lines.questionNotSaved);
  }

  /** Returns the question the reply ends on, if any. */
  async answer(): Promise<Question | null> {
    try {
      const { question, text } = this.turn;
      if (question?.kind === "place_order") {
        const reply = readReply(text);
        if (reply === "yes") return await this.#place(question.confirmationId);
        if (reply === "no") return await this.#leaveUnplaced(question.confirmationId);
      } else if (question && question.kind !== "clarify") {
        return await this.#hearAnswer(question);
      }
      return await this.#converse();
    } catch (error) {
      if (!this.deps.signal?.aborted) logUnexpected("a Genie turn", error);
      this.reply.say(this.#lines.broke);
      return null;
    }
  }

  // --- The user answered Genie's question. No model is involved. ------------

  async #hearAnswer(question: PendingQuestion): Promise<Question | null> {
    const { kind, cartVersion } = question;
    const { reply, edits } =
      kind === "over_budget"
        ? await this.#readApproval(question)
        : { reply: readStartAgain(this.turn.text), edits: question.edits };
    if (reply === "no") return this.#standDown(kind);
    const asTheySaw = (await this.#cartVersion()) === cartVersion;
    // "Its fine" once could mean "leave it". Said again to a question with nothing but the dishes, it
    // is a yes, unless that would empty a ticket.
    const settled = reply === "unclear" && question.askedTwice && kind === "over_budget";
    if (reply === "unclear" && asTheySaw && !settled) {
      const words = (await this.#wording(edits)).askAgain(question);
      return this.#ask({ kind, edits, cartVersion, askedTwice: true }, words);
    }
    const andMore = reply === "yes_and_more" && asTheySaw;
    if (reply !== "yes" && !settled && !andMore) return this.#converse();

    const added = await this.#runAgreed({ kind, edits, cartVersion });
    // Lifting one block can reveal the next: a fresh ticket can still be over budget.
    if (this.#pending.held) return this.#askToLift();
    if (!andMore) return added ? this.#askToPlace() : null;
    this.#agreed = { edits, told: this.reply.modelText.trim() };
    return this.#converse();
  }

  /** Reads the answer to "add them anyway?", and which of the edits it is about. */
  async #readApproval({
    edits,
  }: PendingQuestion): Promise<{ reply: Approval["reply"]; edits: CartEdit[] }> {
    const { text } = this.turn;
    const facts = await findDishes(this.deps.db, edits);
    const asked = dishesAsked(edits, facts);
    const read = (words: string, among = edits) => {
      const approval = readApproval(words, asked);
      const only = "only" in approval ? approval.only?.map((i) => asked[i]?.id) : undefined;
      return {
        reply: approval.reply,
        edits: only ? among.filter(({ dish_id }) => only.includes(dish_id)) : among,
      };
    };

    // "Make it 1100" answers the question too, when what was asked about fits in that.
    const raised = raisedLimit(text);
    if (raised) {
      const { rupees, per, rest } = raised;
      const cart = await this.deps.toolbox.call("view_cart", {});
      if (!cart.ok) throw new Error(`Could not read the ticket: ${cart.refusal.code}`);
      const { total, limit } = overruns(edits, [], cart.output, facts);
      // "Make it 200" is about whatever the question was about. With no limit on the whole ticket
      // broken, that is the price of a dish.
      const aboutDishes = per === "dish" || (per === "same" && limit === null);
      const fits = aboutDishes
        ? edits.every(({ dish_id }) => (facts.get(dish_id)?.price ?? 0) <= rupees)
        : total <= rupees;
      if (!fits) return { reply: "other", edits };
      const held = edits.map(({ max_total: _, ...edit }) =>
        aboutDishes ? { ...edit, max_price: rupees } : { ...edit, max_total: rupees },
      );
      return read(`yes ${rest}`, held);
    }

    return read(text);
  }

  /**
   * Runs what they said yes to. Any of it can still be refused, and the rest goes on without it.
   * Returns whether anything went on the ticket.
   */
  async #runAgreed({
    kind,
    edits,
    cartVersion,
  }: Omit<PendingQuestion, "askedIn">): Promise<boolean> {
    const wording = await this.#wording(edits);
    let version = await this.#cartVersion();
    // The yes was about the ticket they saw. If it has changed, try again without any permission,
    // and Genie asks again with the new amounts if one is still needed.
    const asTheySaw = version === cartVersion;
    const changes: string[] = [];
    const added: CartEdit[] = [];
    const refused: Said[] = [];
    for (const edit of edits) {
      // The first dish that goes on empties the old ticket. After that there is nothing to empty.
      const allowed =
        kind === "over_budget"
          ? { ...edit, allow_over_budget: true }
          : { ...edit, replace_cart: added.length === 0 };
      const result = await this.#edit(asTheySaw ? allowed : withoutPermissions(edit), version);
      if (result.ok) {
        version += 1;
        added.push(edit);
        changes.push(result.output.change);
      } else if (!result.waits) {
        refused.push(wording.notAdded(edit, result.refusal.message));
      }
    }
    if (added.length > 0) {
      const plain = added.every(
        (edit) => edit.mode !== "set" && !edit.replace_dish_id && !edit.replace_cart,
      );
      // The service's own sentence also says what left the ticket.
      if (plain && kind === "over_budget") this.#say(wording.added(added));
      else this.reply.say(changes.join(" "));
    }
    for (const line of refused) this.#say(line);
    return added.length > 0;
  }

  #standDown(kind: PendingQuestion["kind"]): null {
    const { leftOut, keptCart } = this.#lines;
    this.reply.say({ over_budget: leftOut, replace_cart: keptCart }[kind]);
    return null;
  }

  /** The ticket has a button for the same question, so a no can come after a yes. */
  async #leaveUnplaced(confirmationId: string): Promise<null> {
    const { db, now } = this.deps;
    const order = await orderSinceQuote({ db, userId: this.turn.userId, now }, confirmationId);
    if (order) this.#showOrder(order);
    this.reply.say(order ? this.#lines.placedAnyway(order) : this.#lines.notPlaced);
    return null;
  }

  async #place(confirmationId: string): Promise<Question | null> {
    const input = { confirmation_id: confirmationId };
    let result: ToolResult<"place_order">;
    try {
      // The id works once, so asking again after a lost answer cannot order twice.
      const place = async () => {
        const answer = await this.#use("place_order", input);
        // The server broke, perhaps after the order was saved. That is not a no.
        if (!answer.ok && answer.refusal.code === "INTERNAL") throw new Error("No clear answer");
        return answer;
      };
      result = await place().catch(place);
    } catch (error) {
      logUnexpected("placing an order from chat", error);
      this.reply.ticket({ kind: "unsure" });
      this.reply.say(this.#lines.placeUnknown);
      return null;
    }
    if (!result.ok) {
      const { code, message, details } = result.refusal;
      if (code === "CONFIRMATION_USED" && typeof details.order_id === "string") {
        return this.#findPlaced(details.order_id);
      }
      // Used without an order: the first of two yeses, given elsewhere or with its answer lost.
      if (["CONFIRMATION_USED", "CONFIRMATION_EXPIRED", "CONFIRMATION_STALE"].includes(code)) {
        this.reply.say(this.#lines.quoteChanged);
        return this.#askToPlace();
      }
      this.reply.say(message);
      return null;
    }
    const { order, next_confirmation: next } = result.output;
    if (next) return this.#showQuote(next);
    if (order) {
      this.#showOrder(order);
      this.reply.say(this.#lines.placed(order));
    }
    return null;
  }

  /** It went through already: from the ticket, another tab, or a first try whose answer got lost. */
  async #findPlaced(orderId: string): Promise<null> {
    try {
      const placed = await this.#use("track_order", { order_id: orderId });
      if (placed.ok) {
        this.reply.say(this.#lines.placed(placed.output));
        return null;
      }
    } catch (error) {
      logUnexpected("finding a placed order", error);
    }
    this.reply.ticket({ kind: "unsure" });
    this.reply.say(this.#lines.alreadyPlaced);
    return null;
  }

  // --- Questions only the host may ask --------------------------------------

  async #askToPlace(): Promise<Question | null> {
    const preview = await this.#use("preview_order", {});
    if (preview.ok) return this.#showQuote(preview.output);
    this.reply.say(preview.refusal.message);
    return null;
  }

  #showQuote(quote: Quote): Question {
    this.reply.ticket({ kind: "quote", quote });
    this.reply.say(quote.stage === 2 ? this.#lines.askAgain(quote) : this.#lines.askToPlace(quote));
    this.reply.data("choices", { options: [this.#lines.yes.place, this.#lines.no] });
    return { kind: "place_order", confirmationId: quote.confirmation_id };
  }

  async #askToLift(): Promise<Question | null> {
    const { held } = this.#pending;
    if (!held) return null;
    const { kind, edits } = held;
    // Read before the amounts. Should the ticket change in between, a yes to them lapses.
    const cartVersion = await this.#cartVersion();
    const [cart, wording] = await Promise.all([
      this.deps.toolbox.call("view_cart", {}),
      this.#wording(edits),
    ]);
    if (!cart.ok) throw new Error(`Could not read the ticket: ${cart.refusal.code}`);
    return this.#ask({ kind, edits, cartVersion }, wording.ask(held, cart.output));
  }

  #ask(question: Unasked<PendingQuestion>, words: Said): Question {
    this.#say(words);
    this.reply.data("choices", { options: [this.#lines.yes.goAhead, this.#lines.no] });
    return question;
  }

  #wording(edits: CartEdit[]): Promise<Wording> {
    return Wording.about(this.deps.db, edits, this.#lines);
  }

  #say({ shown, forModel }: Said): void {
    this.reply.say(shown, forModel);
  }

  #cartVersion(): Promise<number> {
    return cartVersion(this.deps.db, this.turn.userId);
  }

  /**
   * Edits the ticket as it was at this version. Any permission in the edit is about that ticket, so
   * the service ignores it if the ticket changes first. `waits` means the user will be asked.
   */
  async #edit(edit: CartEdit, version: number) {
    const result = await this.#use("add_to_cart", edit, { cartVersion: version });
    return { ...result, waits: !result.ok && this.#pending.refused(edit, result.refusal) };
  }

  /** An edit the model asked for, held to what the user said. */
  async #editForModel(input: z.output<typeof modelCartEdit>): Promise<string> {
    const { dish_id, mode, replace_dish_id } = input;
    const isIt = (other: { dish_id: string }) => other.dish_id === dish_id;
    // The model may repeat what their yes has just added, and they would get two.
    if (mode !== "set" && !replace_dish_id && this.#agreed?.edits.some(isIt)) {
      if (this.#cart?.items.some(isIt)) {
        return `Not added again: their yes already put [${dish_id}] on the ticket. To change how many, use mode "set" with the full number.`;
      }
    }
    const edit = withinLimits(input, this.#limits, this.#cart?.budget);
    const result = await this.#edit(edit, await this.#cartVersion());
    return result.ok ? resultView("add_to_cart", result.output) : refusalView(result.refusal);
  }

  // --- The model's part ------------------------------------------------------

  async #converse(): Promise<Question | null> {
    const { db, limits, models, now, toolbox } = this.deps;
    const { userId, history } = this.turn;
    if (models.length === 0) return this.#stepAside("unavailable");
    if (!(await reserveModelTurn(db, this.turn, limits, now()))) return this.#stepAside("limit");

    const [profile, usual, notes, cart, latest] = await Promise.all([
      findProfile(db, userId),
      usualDishes(db, userId, now()),
      listNotes(db, userId),
      toolbox.call("view_cart", {}),
      toolbox.call("track_order", {}),
    ]);
    if (!profile) throw new CommerceError("PROFILE_REQUIRED", "Set up a profile first.");
    if (!cart.ok) throw new Error(`Could not read the ticket: ${cart.refusal.code}`);
    this.#setCart(cart.output);
    this.#limits = readLimits(history, latest.ok ? new Date(latest.output.placed_at) : null);
    // A limit on one dish was for the one they have just said yes to.
    if (this.#agreed && this.#limits.dish) this.#limits.dish.used = true;
    const shown = await this.#recallShownDishes();
    const pending = this.#pendingBefore();
    // The question named these, and "just the salad" may mean one that no search has shown.
    for (const [id, dish] of pending ? await findDishes(db, pending.edits) : []) {
      shown.set(id, dish);
      this.#known.set(id, dish);
    }
    // The usual dishes leave out cancelled orders, and people ask about those too.
    for (const item of latest.ok ? latest.output.items : []) {
      this.#known.set(item.dish_id, { name: item.name, price: item.unit_price });
    }
    for (const dish of usual) this.#known.set(dish.dishId, { name: dish.name, price: dish.price });

    const situation = describeSituation({
      now: now(),
      weather: (await this.deps.weatherIn?.(profile.city)) ?? null,
      profile,
      cart: cart.output,
      order: latest.ok ? latest.output : null,
      usual,
      notes: notes.map(({ note }) => note),
      shown,
      done: this.#earlierSteps(),
      pending,
      language: this.#language,
      justAsked: this.turn.question?.kind === "clarify",
    });
    const messages = history.map(({ role, text }) => ({ role, content: text }));

    let answered = false;
    let free = true;
    const alreadySaid = this.reply.parts.length;
    const silent = () => this.reply.parts.length === alreadySaid;
    for (const candidate of models) {
      if (this.deps.signal?.aborted) break;
      try {
        await this.#generate(candidate, situation, messages);
        answered = true;
        break;
      } catch (error) {
        if (this.deps.signal?.aborted) break;
        logUnexpected(`Genie model ${candidate.id}`, error);
        free &&= wasTurnedAway(error);
        // Once something reached the user or the ticket, another model must not start over.
        if (!silent()) break;
      }
    }
    this.reply.endText();
    if (!answered && this.deps.signal?.aborted) return this.#stopShort();
    if (!answered && silent()) {
      if (free) await releaseModelTurn(db, this.turn);
      return this.#stepAside("unavailable");
    }
    return this.#wrapUp(answered);
  }

  #pendingBefore() {
    const { question } = this.turn;
    if (!question || question.kind === "place_order") return null;
    if (question.kind === "clarify") {
      return question.unasked ? { ...question.unasked, state: "unasked" as const } : null;
    }
    return this.#agreed
      ? { kind: question.kind, ...this.#agreed, state: "agreed" as const }
      : { kind: question.kind, edits: question.edits, state: "open" as const };
  }

  /** The browser left. The stored reply says how things stand, and asks nothing. */
  async #stopShort(): Promise<null> {
    // The SDK does not wait for the tools it started, and what they did belongs in the reply.
    await this.#queue;
    const { allergyNotSaved, stopped } = this.#lines;
    this.reply.say((await this.#missedAnAllergy()) ? allergyNotSaved : stopped);
    return null;
  }

  /** Decides what the reply ends on. At most one question, so a yes can mean only one thing. */
  async #wrapUp(answered: boolean): Promise<Question | null> {
    // Nothing checks dishes against an allergy that was not saved, so this is no time to sell any.
    if (await this.#missedAnAllergy()) {
      this.reply.say(this.#lines.allergyNotSaved);
      return null;
    }
    this.#showDishes();
    if (this.#clarification) {
      const { question, options } = this.#clarification;
      this.reply.endText();
      this.reply.text(this.#withNames(question), question);
      this.reply.endText();
      if (options.length > 0) {
        this.reply.data("choices", { options: options.map((option) => this.#withNames(option)) });
      }
      return this.#clarify();
    }
    if (/\?["')\s]*$/.test(this.reply.modelText)) return this.#clarify();
    if (this.#pending.held) return this.#askToLift();
    const hasItems = (this.#cart?.items.length ?? 0) > 0;
    if (hasItems && (this.#cartChanged || this.#offerRequested)) return this.#askToPlace();
    if (this.reply.modelText.trim() === "") {
      this.reply.say(answered ? this.#lines.lost : this.#lines.broke);
    }
    return null;
  }

  /** The model's question is the one they see, so what was refused has to wait for the next reply. */
  #clarify(): Question {
    const { held } = this.#pending;
    if (!held) return { kind: "clarify" };
    return { kind: "clarify", unasked: { kind: held.kind, edits: held.edits } };
  }

  /** Swaps dish ids for names in words that did not arrive as a stream. */
  #withNames(text: string): string {
    const refs = new DishRefs(this.#known);
    return refs.push(text) + refs.end();
  }

  /** What earlier replies looked up or changed. The messages alone hold only what Genie said. */
  #earlierSteps(): string[] {
    return this.turn.history
      .flatMap(({ parts }) => parts)
      .flatMap((part) => (part.type === "data-step" ? [part.data] : []))
      .filter(({ tool }) => !HOST_STEPS.has(tool))
      .slice(-MAX_EARLIER_STEPS)
      .map(({ label, outcome }) => (outcome ? `${label} (${outcome})` : label));
  }

  /** Asks the profile, because a save can fail after it happened, and another call can make up for it. */
  async #missedAnAllergy(): Promise<boolean> {
    if (this.#unreadAllergyCalls.size > 0) return true;
    if (this.#allergiesHeard.length + this.#allergyNotes.length === 0) return false;
    try {
      const profile = await findProfile(this.deps.db, this.turn.userId);
      return !(
        profile &&
        this.#allergiesHeard.every((phrase) => holdsAllergy(profile, phrase)) &&
        this.#allergyNotes.every((note) => coversNote(profile, note))
      );
    } catch (error) {
      logUnexpected("checking a saved allergy", error);
      return true;
    }
  }

  async #generate(
    { id, model, options }: GenieModel,
    situation: string,
    messages: { role: "user" | "assistant"; content: string }[],
  ): Promise<void> {
    this.#usage.model = id;
    const refs = new DishRefs(this.#known);
    this.#mentioned = refs.mentioned;
    let failure: unknown = null;
    const result = streamText({
      model,
      instructions: [CACHED_RULES, { role: "system", content: situation }],
      messages,
      providerOptions: options,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      tools: this.#tools(),
      stopWhen: [isStepCount(MAX_STEPS), hasToolCall("ask_user"), hasToolCall("offer_order")],
      // The last step has to be words, or the user would get silence.
      prepareStep: ({ stepNumber }) => {
        this.#pending.nextStep();
        return stepNumber === MAX_STEPS - 1 ? { toolChoice: "none" as const } : {};
      },
      maxRetries: 1,
      timeout: { totalMs: 60_000, firstChunkMs: 20_000 },
      abortSignal: this.deps.signal,
      onError: ({ error }) => {
        failure = error;
      },
    });
    for await (const part of result.stream) {
      if (part.type === "text-delta") {
        this.reply.text(refs.push(part.text), part.text);
      } else if (part.type === "text-end") {
        this.reply.text(refs.end(), "");
        this.reply.endText();
      } else if (part.type === "finish-step") {
        const { inputTokens, inputTokenDetails, outputTokens } = part.usage;
        this.#usage.input += inputTokens ?? 0;
        this.#usage.cacheRead += inputTokenDetails.cacheReadTokens ?? 0;
        this.#usage.cacheWrite += inputTokenDetails.cacheWriteTokens ?? 0;
        this.#usage.output += outputTokens ?? 0;
        if (part.finishReason === "content-filter") {
          failure = new Error("The model declined to answer");
        }
      } else if (part.type === "tool-input-start" && part.toolName === "add_allergy") {
        this.#unreadAllergyCalls.add(part.id);
      } else if (part.type === "tool-call" && part.toolName === "add_allergy") {
        const words = allergiesIn(part.input);
        this.#allergiesHeard.push(...words);
        if (words.length > 0) this.#unreadAllergyCalls.delete(part.toolCallId);
        else this.#unreadAllergyCalls.add(part.toolCallId);
      } else if (part.type === "tool-error" && part.toolName === "add_allergy") {
        const done = this.reply.step(ALLERGY_STEP);
        done({ status: "refused", outcome: "could not save it", code: "INVALID_INPUT" });
      } else if (part.type === "error") {
        failure = part.error;
      } else if (part.type === "abort") {
        failure = new Error(part.reason ?? "The model took too long");
      }
    }
    if (failure) throw failure;
  }

  #tools() {
    const viaMcp = <T extends ToolName>(name: T, input: ToolInput<T>) =>
      this.#forModel(name, async () => {
        const result = await this.#use(name, input);
        return result.ok ? resultView(name, result.output) : refusalView(result.refusal);
      });
    const { search_restaurants, get_menu, track_order, cancel_order } = toolContract;
    return {
      search_restaurants: tool({
        description: search_restaurants.description,
        inputSchema: search_restaurants.input,
        execute: (input) => viaMcp("search_restaurants", input),
      }),
      get_menu: tool({
        description: get_menu.description,
        inputSchema: get_menu.input,
        execute: (input) => viaMcp("get_menu", input),
      }),
      add_to_cart: tool({
        description:
          "Add a dish to the ticket, change its quantity, remove it or swap it. For several dishes, call it for all of them in the same step. Anything that breaks the user's diet, allergies, limit or delivery area is refused. If it is refused over a limit or for being from another restaurant and another dish would do, look for one that fits. If they want this one, stop there: the next line asks them.",
        inputSchema: modelCartEdit,
        execute: (input) => this.#forModel("add_to_cart", () => this.#editForModel(input)),
      }),
      track_order: tool({
        description: track_order.description,
        inputSchema: track_order.input,
        execute: (input) => viaMcp("track_order", input),
      }),
      ...(asksToCancel(this.turn.text) && {
        cancel_order: tool({
          description: cancel_order.description,
          inputSchema: cancel_order.input,
          execute: (input) => viaMcp("cancel_order", input),
        }),
      }),
      offer_order: tool({
        description:
          "Show the total of the current ticket and ask the user to approve it. Ends your turn. Not needed after a change to the ticket, because the next line then asks by itself.",
        inputSchema: z.object({}),
        execute: async () => {
          this.#offerRequested = true;
          return "The next line asks the user.";
        },
      }),
      ...(this.turn.question?.kind !== "clarify" && {
        ask_user: tool({
          description:
            "Ask one short question when different answers would lead to different food. Ends your turn, so write nothing else.",
          inputSchema: z.object({
            question: z.string().trim().min(1).max(200),
            options: z
              .array(z.string().trim().min(1).max(40))
              .max(4)
              .describe(
                "Two to four short answers they can tap. Empty when any answer is possible",
              ),
          }),
          execute: async (input) => {
            this.#clarification = input;
            return "Asked. Wait for the answer.";
          },
        }),
      }),
      remember: tool({
        description:
          "Save a lasting taste the user stated about themselves, e.g. 'likes very spicy food'. Never allergies or diet.",
        inputSchema: z.object({ note: plainText(120).trim().min(3) }),
        execute: ({ note }) =>
          this.#forModel("remember", async () => {
            const allergy = allergyInNote(note);
            if (allergy) {
              this.#allergyNotes.push(allergy);
              return "Not saved, because a note does not rule out any dish. Use add_allergy.";
            }
            const save = () => saveNote(this.deps.db, this.turn.userId, note);
            await this.#save({ tool: "remember", label: "Made a note" }, save, () => note);
            return "Saved.";
          }),
      }),
      add_allergy: tool({
        description:
          "Add allergies the user says they have to their profile. From then on the app refuses dishes that list them.",
        inputSchema: z.object({
          allergens: z
            .array(plainText(40).trim().min(1))
            .min(1)
            .max(20)
            .describe("One food in each, e.g. 'peanut', 'kiwi'"),
        }),
        execute: ({ allergens }) =>
          this.#forModel("add_allergy", () => this.#addAllergies(allergens)),
      }),
    };
  }

  /** Only ever adds. Taking an allergy off is a deliberate act on the profile page. */
  async #addAllergies(raw: string[]): Promise<string> {
    const saved = await this.#save(
      ALLERGY_STEP,
      () => addAllergens(this.deps.db, this.turn.userId, raw),
      (profile) =>
        `avoiding ${[...profile.allergens, ...profile.unverifiableAllergens].join(", ")}`,
    );
    const cart = await this.deps.toolbox.call("view_cart", {});
    if (cart.ok) {
      this.#setCart(cart.output);
      this.reply.ticket({ kind: "cart", cart: cart.output });
    }
    const issues = cart.ok ? cart.output.issues.map(issueView) : [];
    return [
      `Saved. Now refused: ${saved.allergens.join(", ") || "nothing"}. Tell them it is on their profile.`,
      saved.unverifiableAllergens.length > 0 &&
        `Restaurants do not list ${saved.unverifiableAllergens.join(", ")}, so say you cannot check for it.`,
      ...issues.map((issue) => `Problem in the ticket: ${issue}`),
    ]
      .filter(Boolean)
      .join("\n");
  }

  // --- Shared plumbing --------------------------------------------------------

  /**
   * Runs one of the model's tools. Left to itself, the SDK hands the model the text of whatever was
   * thrown, and the text of a failed query is the query and its values.
   */
  #forModel(name: string, job: () => Promise<string>): Promise<string> {
    return this.#inOrder(async () => {
      try {
        return await job();
      } catch (error) {
        if (!this.deps.signal?.aborted) logUnexpected(`Genie's ${name}`, error);
        return TOOL_BROKE;
      }
    });
  }

  /** What Genie saves about the user without an MCP tool still gets its line in the trace. */
  async #save<T>(
    step: Pick<StepData, "tool" | "label">,
    job: () => Promise<T>,
    outcome: (saved: T) => string,
  ): Promise<T> {
    const done = this.reply.step(step);
    try {
      const saved = await job();
      done({ status: "done", outcome: outcome(saved) });
      return saved;
    } catch (error) {
      done({ status: "refused", outcome: "could not save it", code: "INTERNAL" });
      throw error;
    }
  }

  #inOrder<T>(job: () => Promise<T>): Promise<T> {
    const next = this.#queue.then(job);
    this.#queue = next.catch(() => undefined);
    return next;
  }

  /** Every tool call the user should know about goes through here, so the trace has no gaps. */
  async #use<T extends ToolName>(
    name: T,
    input: ToolInput<T>,
    options?: CallOptions,
  ): Promise<ToolResult<T>> {
    const done = this.reply.step({ tool: name, label: describeCall(name, input) });
    this.#usage.calls += 1;
    let result: ToolResult<T>;
    try {
      result = await this.deps.toolbox.call(name, input, options);
    } catch (error) {
      done({ status: "refused", outcome: "no answer", code: "INTERNAL" });
      throw error;
    }
    if (result.ok) {
      done({ status: "done", outcome: describeOutcome(name, result.output) });
      this.#learn(name, result.output);
    } else {
      const { code, message } = result.refusal;
      done({ status: "refused", outcome: message, code });
    }
    return result;
  }

  /** Takes from a result what the rest of the turn and the browser need. */
  #learn(name: ToolName, output: unknown): void {
    if (name === "search_restaurants") {
      const { restaurants } = output as ToolOutput<"search_restaurants">;
      for (const { dishes, ...restaurant } of restaurants) this.#learnDishes(restaurant, dishes);
    } else if (name === "get_menu") {
      const { restaurant, dishes } = output as ToolOutput<"get_menu">;
      this.#learnDishes(restaurant, dishes);
    } else if (name === "add_to_cart") {
      const { change: _, ...cart } = output as ToolOutput<"add_to_cart">;
      this.#setCart(cart);
      this.#cartChanged = true;
      this.#pending.succeeded();
      this.reply.ticket({ kind: "cart", cart });
    } else if (name === "track_order" || name === "cancel_order") {
      this.#showOrder(output as Order);
    }
  }

  #learnDishes(restaurant: Restaurant, dishes: Dish[]): void {
    for (const dish of dishes) {
      this.#known.set(dish.dish_id, dish);
      this.#cards.set(dish.dish_id, {
        ...dish,
        restaurant_id: restaurant.restaurant_id,
        restaurant_name: restaurant.name,
      });
    }
  }

  #setCart(cart: Cart): void {
    this.#cart = cart;
    for (const item of cart.items) {
      this.#known.set(item.dish_id, { name: item.name, price: item.unit_price });
    }
  }

  #showOrder(order: Order): void {
    this.reply.ticket({ kind: "order", order });
    this.reply.data("order", { order_id: order.order_id });
  }

  /** The dishes the reply talks about, as rows the user can add. The ticket shows its own. */
  #showDishes(): void {
    const onTicket = new Set(this.#cart?.items.map((item) => item.dish_id));
    const dishes = [...this.#mentioned]
      .filter((id) => !onTicket.has(id))
      .flatMap((id) => this.#cards.get(id) ?? [])
      .slice(0, MAX_CARDS);
    if (dishes.length > 0) this.reply.data("dishes", { dishes });
  }

  /** The dishes in Genie's last few replies, in the order the user saw them. */
  async #recallShownDishes(): Promise<KnownDishes> {
    const shown: KnownDishes = new Map();
    const replies = this.turn.history.slice(-6).filter(({ role }) => role === "assistant");
    const refs = new Set(replies.flatMap(({ text }) => refsIn(text)));
    const named = await findDishes(
      this.deps.db,
      [...refs].map((id) => ({ dish_id: id })),
    );
    const onTicket = new Set(this.#cart?.items.map((item) => item.dish_id));

    for (const { text, parts } of replies) {
      const rows = parts.flatMap((part) => (part.type === "data-dishes" ? part.data.dishes : []));
      for (const dish of rows) {
        shown.set(dish.dish_id, dish);
        this.#known.set(dish.dish_id, dish);
        this.#cards.set(dish.dish_id, dish);
      }
      const words = parts.map((part) => (part.type === "text" ? part.text : "")).join(" ");
      for (const id of refsIn(text)) {
        const dish = named.get(id);
        // An id that no tool had returned was dropped, so the user never saw that dish.
        if (!dish || !words.includes(dish.name)) continue;
        this.#known.set(id, dish);
        // A question has no rows under it, only the names in its text.
        if (rows.length === 0 && !onTicket.has(id)) shown.set(id, dish);
      }
    }
    return shown;
  }

  #stepAside(reason: "unavailable" | "limit"): null {
    this.reply.say(reason === "limit" ? this.#lines.limit : this.#lines.offline);
    this.reply.data("offline", { reason });
    return null;
  }
}
