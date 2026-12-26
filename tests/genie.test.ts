import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { inspect } from "node:util";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { GenieMessage } from "@/contract/chat";
import { CommerceError } from "@/contract/errors";
import type { ToolInput, ToolName } from "@/contract/tools";
import { asksToCancel } from "@/server/agent/cancel-request";
import { listNotes, saveNote } from "@/server/agent/memory";
import type { GenieChunk } from "@/server/agent/reply-writer";
import { latestConversation, openTurn } from "@/server/agent/store";
import type { Toolbox } from "@/server/agent/toolbox";
import { takeTurn } from "@/server/agent/turn";
import { conversations, memories, messages, orders, quotes, restaurants } from "@/server/db/schema";
import {
  addAllergens,
  findProfile,
  profileInputSchema,
  saveProfile,
} from "@/server/identity/profiles";
import { type Customer, newCustomer, newRestaurant, seedCatalogue } from "./support/commerce";
import { createTestDb } from "./support/db";

const { db } = createTestDb();
beforeAll(() => seedCatalogue(db));

// --- A scripted model ---------------------------------------------------------

type Call = [name: string, input: unknown];
type Step =
  | { say?: string; call?: Call; calls?: Call[] }
  /** The provider goes silent halfway through a call to this tool. */
  | { cutOff: string }
  /** The browser leaves while the provider is still sending this. */
  | { leaves: () => void; during: LanguageModelV4StreamPart[] }
  | "fail"
  | "turned away";

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 10, text: 10, reasoning: undefined },
};

function scripted(steps: Step[]) {
  const queue = [...steps];
  return new MockLanguageModelV4({
    doStream: async () => {
      const step = queue.shift();
      if (!step) throw new Error("The model was called more often than the script allows");
      if (step === "fail") throw new Error("Model provider is down");
      if (step === "turned away") {
        throw new APICallError({
          message: "Overloaded",
          url: "https://model.test",
          requestBodyValues: {},
          statusCode: 529,
          isRetryable: false,
        });
      }
      if ("leaves" in step) {
        const parts = [...step.during];
        return {
          stream: new ReadableStream<LanguageModelV4StreamPart>({
            async pull(controller) {
              const part = parts.shift();
              if (part) return controller.enqueue(part);
              await sleep(20);
              step.leaves();
              // The provider has more to say, and nobody reads it.
              return new Promise(() => {});
            },
          }),
        };
      }
      const chunks: LanguageModelV4StreamPart[] = [];
      if ("cutOff" in step) {
        chunks.push(
          { type: "tool-input-start", id: "c", toolName: step.cutOff },
          { type: "tool-input-delta", id: "c", delta: '{"allerg' },
          { type: "error", error: new Error("The connection was lost") },
        );
        return { stream: simulateReadableStream({ chunks }) };
      }
      if (step.say !== undefined) {
        chunks.push(
          { type: "text-start", id: "t" },
          ...step.say
            .split(/(?<=\s)/)
            .map((delta) => ({ type: "text-delta" as const, id: "t", delta })),
          { type: "text-end", id: "t" },
        );
      }
      const calls = step.calls ?? (step.call ? [step.call] : []);
      for (const [toolName, input] of calls) {
        const text = typeof input === "string" ? input : JSON.stringify(input);
        chunks.push({ type: "tool-call", toolCallId: randomUUID(), toolName, input: text });
      }
      const finish = calls.length > 0 ? ("tool-calls" as const) : ("stop" as const);
      chunks.push({ type: "finish", finishReason: { unified: finish, raw: undefined }, usage });
      return { stream: simulateReadableStream({ chunks }) };
    },
  });
}

// --- A person chatting --------------------------------------------------------

type BeforeCall = (tool: ToolName) => Promise<void>;
/** The server breaks before it does what it was asked, or after it, when it can no longer say so. */
type Breaks = (tool: ToolName) => "before" | "after" | undefined;

function toolboxOf(
  customer: Customer,
  { beforeCall, breaks }: { beforeCall?: BeforeCall; breaks?: Breaks },
): Toolbox {
  return {
    async call(name, input, options) {
      await beforeCall?.(name);
      const broken = breaks?.(name);
      const internal = { code: "INTERNAL", message: "It broke.", details: {} } as const;
      if (broken === "before") return { ok: false, refusal: internal };
      try {
        const output = await customer.call(name, input, options);
        return broken ? { ok: false, refusal: internal } : { ok: true, output };
      } catch (error) {
        if (error instanceof CommerceError) return { ok: false, refusal: error.toJSON() };
        throw error;
      }
    },
    close: async () => {},
  };
}

function chatWith(customer: Customer) {
  const conversationId = randomUUID();
  let lastReply: string | null = null;
  return {
    conversationId,
    /** Sends a message and returns what the browser would receive. */
    async send(
      text: string,
      script: Step[] | Step[][] = [],
      options: {
        replyTo?: string | null;
        limits?: { user: number; total: number };
        beforeCall?: BeforeCall;
        breaks?: Breaks;
        db?: typeof db;
        signal?: AbortSignal;
      } = {},
    ) {
      const scripts = (Array.isArray(script[0]) ? script : [script]) as Step[][];
      const models = scripts.map(scripted);
      const turn = await openTurn(db, customer.userId, {
        conversation_id: conversationId,
        message: { id: randomUUID(), text },
        reply_to: options.replyTo === undefined ? lastReply : options.replyTo,
      });
      const chunks: GenieChunk[] = [];
      await takeTurn(
        turn,
        {
          db: options.db ?? db,
          toolbox: toolboxOf(customer, options),
          models: models.map((model, index) => ({ id: `model-${index}`, model })),
          limits: options.limits ?? { user: 1000, total: 1_000_000 },
          now: () => new Date(),
          signal: options.signal,
        },
        (chunk) => chunks.push(chunk),
      );
      const start = chunks.find((chunk) => chunk.type === "start");
      lastReply = start?.type === "start" ? (start.messageId ?? null) : null;
      const says = chunks
        .map((chunk) =>
          chunk.type === "text-delta" ? chunk.delta : chunk.type === "text-end" ? "\n" : "",
        )
        .join("");
      const steps = chunks.flatMap((chunk) =>
        chunk.type === "data-step" && chunk.data.status !== "running" ? [chunk.data] : [],
      );
      const prompts = models.flatMap((model) => model.doStreamCalls);
      return { chunks, says, steps, prompts, replyId: lastReply };
    },
  };
}

const ticketsIn = (chunks: GenieChunk[]) =>
  chunks.flatMap((chunk) => (chunk.type === "data-ticket" ? [chunk.data] : []));

const ordersOf = (customer: Customer) =>
  db.select().from(orders).where(eq(orders.userId, customer.userId));

async function dishFor(customer: Customer, filters: ToolInput<"search_restaurants"> = {}) {
  const found = await customer.call("search_restaurants", { ...filters, limit: 20 });
  const restaurant = found.restaurants[0];
  const dish = restaurant?.dishes[0];
  if (!restaurant || !dish) throw new Error("The catalogue has nothing for this customer");
  return { ...dish, restaurant_id: restaurant.restaurant_id };
}

const add = (dish_id: string, more: Partial<ToolInput<"add_to_cart">> = {}): Step => ({
  call: ["add_to_cart", { dish_id, ...more }],
});
/** Parallel calls, in one step of the model. */
const addAll = (...dish_ids: string[]): Step => ({
  calls: dish_ids.map((dish_id) => ["add_to_cart", { dish_id }]),
});

// --- What must hold -----------------------------------------------------------

describe("a yes", () => {
  it("places the order Genie asked about, without a model", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);

    const asked = await chat.send("get me that", [
      add(dish.dish_id),
      { say: `Added [${dish.dish_id}].` },
    ]);
    expect(asked.says).toContain(`Added ${dish.name} at ₹${dish.price}.`);
    expect(asked.says).toMatch(/Shall I place the order\?/);
    expect(await ordersOf(customer)).toHaveLength(0);

    const placed = await chat.send("haan kar do");
    expect(placed.prompts).toHaveLength(0);
    expect(placed.steps.map((step) => step.tool)).toEqual(["place_order"]);
    expect(await ordersOf(customer)).toHaveLength(1);
  });

  it("means nothing when Genie has not asked", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    await customer.call("add_to_cart", { dish_id: dish.dish_id });
    await customer.call("preview_order", {});
    const reply = await chatWith(customer).send("yes", [{ say: "Sure, what would you like?" }]);
    expect(reply.prompts).toHaveLength(1);
    expect(await ordersOf(customer)).toHaveLength(0);
  });

  it("does not count when it comes with a change", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    const reply = await chat.send("yes, make it two", [
      add(dish.dish_id, { mode: "set", quantity: 2 }),
      { say: "Made it two." },
    ]);
    expect(await ordersOf(customer)).toHaveLength(0);
    expect(reply.says).toContain(`2 × ${dish.name}`);
    expect(reply.says).toMatch(/Shall I place the order\?/);
  });

  it("does not reach back past a newer reply", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    await chat.send("is it spicy?", [{ say: "It is mild." }]);
    await chat.send("ok", [{ say: "Tell me when you are ready." }]);
    expect(await ordersOf(customer)).toHaveLength(0);
  });

  it("does not answer a question the user had not seen", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    await chat.send("yes", [{ say: "Yes to what?" }], { replyTo: null });
    expect(await ordersOf(customer)).toHaveLength(0);
  });

  it("is asked for twice above ₹2,000", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const quantity = Math.ceil(2_100 / dish.price);
    const chat = chatWith(customer);
    await chat.send("a lot of it", [add(dish.dish_id, { quantity }), { say: "Added." }]);
    const first = await chat.send("yes");
    expect(first.says).toMatch(/second yes/);
    expect(await ordersOf(customer)).toHaveLength(0);
    await chat.send("yes");
    expect(await ordersOf(customer)).toHaveLength(1);
  });

  it("does not order a ticket that changed after the question", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    await customer.call("add_to_cart", { dish_id: dish.dish_id, mode: "set", quantity: 3 });
    const reply = await chat.send("yes");
    expect(await ordersOf(customer)).toHaveLength(0);
    expect(reply.says).toContain(`3 × ${dish.name}`);
    await chat.send("yes");
    expect(await ordersOf(customer)).toHaveLength(1);
  });
});

describe("a yes whose answer gets lost", () => {
  const askedToPlace = async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    return { customer, chat };
  };

  it("finds the order it placed", async () => {
    const { customer, chat } = await askedToPlace();
    const breaks: Breaks = (tool) => (tool === "place_order" ? "after" : undefined);
    expect((await chat.send("yes", [], { breaks })).says).toContain("Ordered.");
    expect(await ordersOf(customer)).toHaveLength(1);
  });

  it("never says that nothing happened when it cannot tell", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { chat } = await askedToPlace();
    const breaks: Breaks = (tool) => (tool === "place_order" ? "before" : undefined);
    const reply = await chat.send("yes", [], { breaks });
    expect(reply.says).toContain("cannot tell whether that went through");
    expect(ticketsIn(reply.chunks).at(-1)).toEqual({ kind: "unsure" });
    log.mockRestore();
  });

  it.each(["refused", "thrown"])("says it went through when the order is %s", async (how) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { customer, chat } = await askedToPlace();
    const reply = await chat.send("yes", [], {
      breaks: (tool) =>
        ({ place_order: "after" as const, track_order: "before" as const })[tool as string],
      beforeCall: async (tool) => {
        if (how === "thrown" && tool === "track_order") throw new Error("No connection");
      },
    });
    expect(await ordersOf(customer)).toHaveLength(1);
    expect(reply.says).toContain("That order went through");
    expect(ticketsIn(reply.chunks).at(-1)).toEqual({ kind: "unsure" });
    expect(reply.says).not.toContain("try that again");
    log.mockRestore();
  });

  it("asks again when it was the first of two", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const quantity = Math.ceil(2_100 / dish.price);
    const chat = chatWith(customer);
    await chat.send("a lot of it", [add(dish.dish_id, { quantity }), { say: "Added." }]);
    let lost = false;
    const breaks: Breaks = (tool) => {
      if (tool !== "place_order" || lost) return undefined;
      lost = true;
      return "after";
    };
    const reply = await chat.send("yes", [], { breaks });
    expect(reply.says).toContain("I did not order");
    expect(reply.says).not.toContain("second id");
    expect(await ordersOf(customer)).toHaveLength(0);
    await chat.send("yes");
    expect(await ordersOf(customer)).toHaveLength(0);
    await chat.send("yes");
    expect(await ordersOf(customer)).toHaveLength(1);
  });
});

describe("a reply that cannot be stored", () => {
  /** A database whose first transactions fail. Storing a reply is the only one a plain yes needs. */
  const failing = (times: number): typeof db => {
    let left = times;
    return new Proxy(db, {
      get(target, key) {
        if (key === "transaction" && left > 0) {
          left -= 1;
          return async () => {
            throw new Error("No connection");
          };
        }
        return Reflect.get(target, key);
      },
    });
  };
  const askedToPlace = async (price = 400) => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    const quantity = Math.ceil(price / dish.price);
    await chat.send("add it", [add(dish.dish_id, { quantity }), { say: "Added." }]);
    return { customer, chat };
  };
  const stored = (id: string | null) =>
    db
      .select()
      .from(messages)
      .where(eq(messages.id, id ?? ""));

  it("is stored on the second try", async () => {
    const { chat } = await askedToPlace();
    const reply = await chat.send("yes", [], { db: failing(1) });
    expect(await stored(reply.replyId)).toHaveLength(1);
  });

  it("does not turn a placed order into an error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { customer, chat } = await askedToPlace();
    const reply = await chat.send("yes", [], { db: failing(2) });
    expect(reply.says.trim()).toMatch(/^Ordered\.[^\n]*$/);
    expect(await ordersOf(customer)).toHaveLength(1);
    expect(await stored(reply.replyId)).toHaveLength(0);
    log.mockRestore();
  });

  it("says that a yes to its question will not count", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { customer, chat } = await askedToPlace(2_100);
    const reply = await chat.send("yes", [], { db: failing(2) });
    expect(reply.says).toContain("may not have been saved");
    await chat.send("yes", [{ say: "Yes to what?" }]);
    expect(await ordersOf(customer)).toHaveLength(0);
    log.mockRestore();
  });
});

describe("a yes to a quote that was already used", () => {
  it("shows the order it placed and does not make another", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    const asked = await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    const quote = asked.chunks.flatMap((chunk) =>
      chunk.type === "data-ticket" && chunk.data.kind === "quote" ? [chunk.data.quote] : [],
    )[0];
    // The user pressed the button on the ticket, then typed yes as well.
    await customer.call("place_order", { confirmation_id: quote?.confirmation_id ?? "" });
    const reply = await chat.send("yes");
    expect(reply.says).toMatch(/^Ordered\./);
    expect(await ordersOf(customer)).toHaveLength(1);
  });
});

describe("a no", () => {
  const askedToPlace = async (price = 400) => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    const quantity = Math.ceil(price / dish.price);
    const asked = await chat.send("add it", [add(dish.dish_id, { quantity }), { say: "Added." }]);
    const [quote] = ticketsIn(asked.chunks).flatMap((update) =>
      update.kind === "quote" ? [update.quote] : [],
    );
    if (!quote) throw new Error("Genie did not ask");
    return { customer, chat, quote };
  };

  it("orders nothing and closes the question", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    const reply = await chat.send("no");
    expect(reply.prompts).toHaveLength(0);
    await chat.send("yes", [{ say: "What would you like?" }]);
    expect(await ordersOf(customer)).toHaveLength(0);
  });

  it("does not deny an order that the ticket's button has placed", async () => {
    const { customer, chat, quote } = await askedToPlace();
    await customer.call("place_order", { confirmation_id: quote.confirmation_id });
    const reply = await chat.send("no");
    expect(reply.says).toMatch(/already gone through.*tell me to cancel it/);
    // Not a request to cancel, so it stays.
    expect((await ordersOf(customer)).map(({ cancelledAt }) => cancelledAt)).toEqual([null]);
  });

  it("knows the order when the button took both yeses", async () => {
    const { customer, chat, quote } = await askedToPlace(2_100);
    const first = await customer.call("place_order", { confirmation_id: quote.confirmation_id });
    await customer.call("place_order", {
      confirmation_id: first.next_confirmation?.confirmation_id ?? "",
    });
    const reply = await chat.send("no");
    expect(reply.says).toContain("already gone through");
  });

  it("knows the order when the ticket was changed before it was placed", async () => {
    const { customer, chat, quote } = await askedToPlace(200);
    await customer.call("add_to_cart", { dish_id: quote.items[0]?.dish_id ?? "", quantity: 1 });
    const changed = await customer.call("preview_order", {});
    await customer.call("place_order", { confirmation_id: changed.confirmation_id });
    const reply = await chat.send("no");
    expect(reply.says).toContain("already gone through");
  });

  it("does not bring up an order from before the question", async () => {
    const { customer, chat, quote } = await askedToPlace();
    await customer.call("place_order", { confirmation_id: quote.confirmation_id });
    await chat.send("the same again", [add(quote.items[0]?.dish_id ?? ""), { say: "Added." }]);
    const reply = await chat.send("no");
    expect(reply.says).toContain("I have not ordered anything");
  });

  it("says that nothing is coming once that order is cancelled", async () => {
    const { customer, chat, quote } = await askedToPlace();
    const { order } = await customer.call("place_order", {
      confirmation_id: quote.confirmation_id,
    });
    await customer.call("cancel_order", { order_id: order?.order_id ?? "" });
    const reply = await chat.send("no");
    expect(reply.says).toMatch(/is cancelled/);
  });

  it("knows the order on its way when a later one is cancelled", async () => {
    const { customer, chat, quote } = await askedToPlace();
    await customer.call("place_order", { confirmation_id: quote.confirmation_id });
    await customer.call("add_to_cart", { dish_id: quote.items[0]?.dish_id ?? "" });
    const second = await customer.call("preview_order", {});
    const { order } = await customer.call("place_order", {
      confirmation_id: second.confirmation_id,
    });
    await customer.call("cancel_order", { order_id: order?.order_id ?? "" });
    const reply = await chat.send("no");
    expect(reply.says).toContain("already gone through");
  });
});

describe("limits only the user can lift", () => {
  it("asks before going over budget, then still asks twice to order", async () => {
    const customer = await newCustomer(db, { budget: 100 });
    const dish = await dishFor(customer, { max_price: 400, sort: "rating" }).catch(() => null);
    // Search leaves out what the budget cannot cover, so take a dish from the unlimited view.
    const rich = await newCustomer(db);
    const wanted = dish && dish.price > 100 ? dish : await dishFor(rich, { max_price: 400 });
    const chat = chatWith(customer);

    const asked = await chat.send("add that", [
      add(wanted.dish_id),
      { say: "That one is over your limit." },
    ]);
    expect(asked.says).toMatch(/Add it anyway\?/);
    expect((await customer.call("view_cart", {})).items).toHaveLength(0);

    const added = await chat.send("yes");
    expect(added.says).toMatch(/Shall I place the order\?/);
    expect((await chat.send("yes")).says).toMatch(/second yes/);
    expect(await ordersOf(customer)).toHaveLength(0);
    await chat.send("yes");
    expect(await ordersOf(customer)).toHaveLength(1);
  });

  it("holds the model to a limit the user stated, even if the model leaves it out", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send(`dinner under ${dish.price - 1}`, [{ say: "Nothing fits." }]);
    const asked = await chat.send("the first one please", [
      add(dish.dish_id),
      { say: "That is over what you said." },
    ]);
    expect(asked.says).toMatch(/Add it anyway\?/);
    expect((await customer.call("view_cart", {})).items).toHaveLength(0);

    // A yes lifts that limit, so the next change does not ask about it again.
    expect((await chat.send("yes")).says).toMatch(/Shall I place the order\?/);
    const more = await chat.send("make it two", [
      { call: ["add_to_cart", { dish_id: dish.dish_id, quantity: 2, mode: "set" }] },
      { say: "Two." },
    ]);
    expect(more.says).toMatch(/Shall I place the order\?/);
    await chat.send("yes");
    await chat.send("yes");
    expect(await ordersOf(customer)).toHaveLength(1);

    // It was about that meal, not the next one.
    const next = await chat.send("the same again", [add(dish.dish_id), { say: "Again." }]);
    expect(next.says).toMatch(/Shall I place the order\?/);
  });

  it("asks before replacing a ticket from another restaurant", async () => {
    const customer = await newCustomer(db);
    const { restaurants } = await customer.call("search_restaurants", { max_price: 400 });
    const [here, there] = restaurants.map((restaurant) => restaurant.dishes[0]?.dish_id ?? "");
    const chat = chatWith(customer);
    await customer.call("add_to_cart", { dish_id: here ?? "" });

    const asked = await chat.send("actually that other one", [
      add(there ?? ""),
      { say: "That is from another kitchen." },
    ]);
    expect(asked.says).toMatch(/Shall I empty it and start again/);
    const kept = await chat.send("no");
    expect(kept.steps).toHaveLength(0);
    expect((await customer.call("view_cart", {})).items[0]?.dish_id).toBe(here);

    await chat.send("hmm, the other one after all", [add(there ?? ""), { say: "Sure." }]);
    await chat.send("yes, empty it and start again");
    expect((await customer.call("view_cart", {})).items[0]?.dish_id).toBe(there);
  });

  it("does not empty a ticket that changed after the question", async () => {
    const customer = await newCustomer(db);
    const { restaurants } = await customer.call("search_restaurants", { max_price: 400 });
    const [here, there] = restaurants.map((restaurant) => restaurant.dishes[0]?.dish_id ?? "");
    const chat = chatWith(customer);
    await customer.call("add_to_cart", { dish_id: here ?? "" });
    await chat.send("that other one", [add(there ?? ""), { say: "From another kitchen." }]);

    // From the menu page, while Genie's question is on screen.
    await customer.call("add_to_cart", { dish_id: here ?? "", quantity: 4 });
    const reply = await chat.send("yes");
    expect(reply.says).toMatch(/Shall I empty it and start again/);
    expect((await customer.call("view_cart", {})).items).toMatchObject([
      { dish_id: here, quantity: 5 },
    ]);
    // This yes is about the ticket as it is now.
    await chat.send("yes");
    expect((await customer.call("view_cart", {})).items).toMatchObject([{ dish_id: there }]);
  });

  it("does not empty a ticket that changes while the yes is being carried out", async () => {
    const customer = await newCustomer(db);
    const { restaurants } = await customer.call("search_restaurants", { max_price: 400 });
    const [here, there] = restaurants.map((restaurant) => restaurant.dishes[0]?.dish_id ?? "");
    const chat = chatWith(customer);
    await customer.call("add_to_cart", { dish_id: here ?? "" });
    await chat.send("that other one", [add(there ?? ""), { say: "From another kitchen." }]);

    // The menu page's edit lands after Genie read the yes and before Genie's own edit.
    const reply = await chat.send("yes", [], {
      beforeCall: async (tool) => {
        if (tool === "add_to_cart") {
          await customer.call("add_to_cart", { dish_id: here ?? "", mode: "set", quantity: 5 });
        }
      },
    });
    expect(reply.says).toMatch(/Shall I empty it and start again/);
    expect((await customer.call("view_cart", {})).items).toMatchObject([
      { dish_id: here, quantity: 5 },
    ]);
  });

  it("asks about each block once when an edit meets two", async () => {
    const customer = await newCustomer(db, { budget: 300 });
    const [small] = (await newRestaurant(db)).dishIds;
    const chat = chatWith(customer);
    await customer.call("add_to_cart", { dish_id: small });
    // From another kitchen, and at ₹343 also over the budget.
    const asked = await chat.send("a dosa", [add("D0001"), { say: "Elsewhere." }]);
    expect(asked.says).toMatch(/Shall I empty it and start again/);
    expect((await chat.send("yes")).says).toMatch(/Add it anyway\?/);
    expect((await customer.call("view_cart", {})).items).toMatchObject([{ dish_id: small }]);
    expect((await chat.send("yes")).says).toMatch(/Shall I place the order\?/);
    expect((await customer.call("view_cart", {})).items).toMatchObject([{ dish_id: "D0001" }]);
  });

  it("does not use a yes about one budget for a tighter one", async () => {
    const customer = await newCustomer(db, { budget: 300 });
    const chat = chatWith(customer);
    await chat.send("a dosa", [add("D0001"), { say: "Over your limit." }]);
    const tighter = profileInputSchema.parse({ diet: "nonveg", city: "Bengaluru", budget: 100 });
    await saveProfile(db, customer.userId, tighter);
    expect((await chat.send("yes")).says).toMatch(/Add it anyway\?/);
    expect((await customer.call("view_cart", {})).items).toHaveLength(0);
  });

  it("asks again about the budget when the ticket grew after the question", async () => {
    const customer = await newCustomer(db, { budget: 400 });
    const chat = chatWith(customer);
    await chat.send("two dosas", [add("D0001", { quantity: 2 }), { say: "Over your limit." }]);
    await customer.call("add_to_cart", { dish_id: "D0001" });
    const reply = await chat.send("yes");
    expect(reply.says).toMatch(/Add it anyway\?/);
    expect((await customer.call("view_cart", {})).items).toMatchObject([{ quantity: 1 }]);
  });

  it("drops the question when the model finds something that fits", async () => {
    const customer = await newCustomer(db, { budget: 300 });
    const rich = await newCustomer(db);
    const cheap = await dishFor(customer, { max_price: 250 });
    const { restaurants } = await rich.call("search_restaurants", { sort: "rating", limit: 20 });
    const dear = restaurants.flatMap(({ dishes }) => dishes).find((dish) => dish.price > 300);
    const reply = await chatWith(customer).send("something nice", [
      add(dear?.dish_id ?? ""),
      add(cheap.dish_id),
      { say: `[${cheap.dish_id}] fits.` },
    ]);
    expect(reply.steps.map(({ tool, status }) => [tool, status])).toEqual([
      ["add_to_cart", "refused"],
      ["add_to_cart", "done"],
      ["preview_order", "done"],
    ]);
    expect(reply.says).toMatch(/Shall I place the order\?/);
  });
});

const [SALAD, CHAAT, BOWL, BROWNIE, LASSI] = [
  "Quinoa Salad (Regular)",
  "Sprouts Chaat (Combo)",
  "Grilled Chicken Bowl (Regular)",
  "Chocolate Brownie (Regular)",
  "Mango Lassi",
];

/** A chat with someone who can order these five dishes, all from one kitchen. */
async function atTheSaladBar(budget?: number) {
  const customer = await newCustomer(db, { budget });
  const { dishIds, restaurantId } = await newRestaurant(db, [
    { name: SALAD, pricePaise: 33_800, allergens: ["tree_nut"] },
    { name: CHAAT, pricePaise: 33_800 },
    { name: BOWL, pricePaise: 33_800 },
    { name: BROWNIE, pricePaise: 18_400 },
    { name: LASSI, pricePaise: 9_000 },
  ]);
  const [salad = "", chaat = "", bowl = "", brownie = "", lassi = ""] = dishIds;
  const ticket = async () => {
    const { items } = await customer.call("view_cart", {});
    return Object.fromEntries(items.map(({ name, quantity }) => [name, quantity]));
  };
  const chat = chatWith(customer);
  return { customer, chat, ticket, restaurantId, salad, chaat, bowl, brownie, lassi };
}

/** With a bowl on the ticket and a limit of ₹400, Genie has asked about the salad and the chaat. */
async function askedAboutTwo() {
  const bar = await atTheSaladBar(400);
  await bar.customer.call("add_to_cart", { dish_id: bar.bowl });
  const asked = await bar.chat.send("add the salad and the chaat", [
    addAll(bar.salad, bar.chaat),
    { say: "Good picks." },
  ]);
  /** From the menu page, while Genie's question is on screen. */
  const swapBowlForLassi = () =>
    bar.customer.call("add_to_cart", { dish_id: bar.lassi, replace_dish_id: bar.bowl });
  return { ...bar, asked, swapBowlForLassi };
}

const LIMIT_QUESTION = /anyway\?|, then\?/;
const ORDER_QUESTION = "Shall I place the order?";
const BOTH_OVER = `${SALAD} and ${CHAAT} would bring it to ₹1,014, which is ₹614 over your ₹400 limit. Add both anyway?`;

describe("dishes refused together", () => {
  const firstMessage = "what is something nutritious under 400";
  const secondMessage =
    "add one of each and then give me a chaat type thing which is also under 400";

  it("does not hold the whole ticket to a limit that was about each dish", async () => {
    const { chat, ticket, bowl, salad, chaat } = await atTheSaladBar();
    await chat.send(firstMessage, [{ say: "The bowl or the salad. Which one sounds good?" }]);
    const added = await chat.send(secondMessage, [addAll(bowl, salad, chaat), { say: "Done." }]);
    expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 1, [CHAAT]: 1 });
    expect(added.says).not.toMatch(LIMIT_QUESTION);
    expect(added.says).toContain(ORDER_QUESTION);
  });

  it("asks about both once, and one answer in plain words adds both", async () => {
    const { customer, chat, ticket, bowl, salad, chaat } = await atTheSaladBar(400);
    await chat.send(firstMessage, [{ say: "The bowl or the salad. Which one sounds good?" }]);
    const asked = await chat.send(secondMessage, [addAll(bowl, salad, chaat), { say: "Yum." }]);
    expect(asked.says).toContain(BOTH_OVER);
    expect(asked.says).not.toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [BOWL]: 1 });

    const added = await chat.send("its alright, add one of each");
    expect(added.prompts).toHaveLength(0);
    expect(added.says).toContain(`Added ${SALAD} and ${CHAAT}.`);
    expect(added.says).toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 1, [CHAAT]: 1 });

    // Over a limit, so it still takes two more yeses to order.
    expect((await chat.send("yes")).says).toMatch(/second yes/);
    expect(await ordersOf(customer)).toHaveLength(0);
    await chat.send("yes");
    expect(await ordersOf(customer)).toHaveLength(1);
  });

  it("asks about the refused one when another went on in the same step", async () => {
    const { chat, ticket, bowl, salad } = await atTheSaladBar(400);
    const two: Call = ["add_to_cart", { dish_id: bowl, quantity: 2 }];
    const asked = await chat.send("two bowls and a salad", [
      { calls: [two, ["add_to_cart", { dish_id: salad }]] },
      { say: "Good picks." },
    ]);
    expect(asked.says).toContain(
      `2 × ${BOWL} would bring it to ₹1,014, which is ₹614 over your ₹400 limit. Add it anyway?`,
    );
    // The yes is about the ticket with the salad on it.
    expect((await chat.send("yes")).says).toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [SALAD]: 1, [BOWL]: 2 });
  });

  it("forgets the refused ones when a later step finds a replacement", async () => {
    const { customer, chat, ticket, bowl, salad, chaat, lassi } = await atTheSaladBar(500);
    await customer.call("add_to_cart", { dish_id: bowl });
    const reply = await chat.send("something with it", [
      addAll(salad, chaat),
      add(lassi),
      { say: "A lassi fits." },
    ]);
    expect(reply.says).not.toMatch(LIMIT_QUESTION);
    expect(reply.says).toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [BOWL]: 1, [LASSI]: 1 });
  });

  it("asks in Hinglish too", async () => {
    const { chat, salad, chaat } = await atTheSaladBar(300);
    const asked = await chat.send("mujhe yeh dono chahiye", [
      addAll(salad, chaat),
      { say: "Badhiya." },
    ]);
    expect(asked.says).toContain(
      `${SALAD} aur ${CHAAT} ke saath total ₹676 ho jayega, yaani aapki ₹300 ki limit se ₹376 zyada. Phir bhi dono add kar doon?`,
    );
  });

  it("leaves dish names out of what the model remembers of the question", async () => {
    const { chat, salad } = await askedAboutTwo();
    const reply = await chat.send("is it spicy?", [{ say: "It is mild." }]);
    const own = reply.prompts[0]?.prompt.filter(({ role }) => role === "assistant");
    expect(JSON.stringify(own)).toContain(`[${salad}] and [`);
    expect(JSON.stringify(own)).not.toContain(SALAD);
  });

  it("starts one new ticket after one yes, and asks about the limit once", async () => {
    const { customer, chat, ticket, bowl, salad, chaat } = await atTheSaladBar(400);
    await customer.call("add_to_cart", { dish_id: (await newRestaurant(db)).dishIds[0] });
    const two: Call = ["add_to_cart", { dish_id: bowl, quantity: 2 }];
    const others = [salad, chaat].map((dish_id): Call => ["add_to_cart", { dish_id }]);
    const asked = await chat.send("two bowls, a salad and a chaat instead", [
      { calls: [two, ...others] },
      { say: "From another kitchen." },
    ]);
    expect(asked.says).toMatch(/Shall I empty it and start again/);

    // Two bowls are over the limit on their own. The salad fits, and then the chaat does not.
    const started = await chat.send("yes");
    expect(await ticket()).toEqual({ [SALAD]: 1 });
    expect(started.says).toContain(
      `2 × ${BOWL} and ${CHAAT} would bring it to ₹1,352, which is ₹952 over your ₹400 limit. Add both anyway?`,
    );
    expect((await chat.send("yes")).says).toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [SALAD]: 1, [BOWL]: 2, [CHAAT]: 1 });
  });

  it("names the dishes a new ticket would start with, from one kitchen only", async () => {
    const { customer, chat, ticket, bowl, salad } = await atTheSaladBar();
    await customer.call("add_to_cart", { dish_id: (await newRestaurant(db)).dishIds[0] });
    const elsewhere = (await newRestaurant(db, [{ name: "Far Plate" }])).dishIds[0];
    const asked = await chat.send("these three", [
      addAll(bowl, elsewhere, salad),
      { say: "From other kitchens." },
    ]);
    expect(asked.says).toContain(`with ${BOWL} and ${SALAD}?`);
    expect(asked.says).not.toContain("Far Plate");
    await chat.send("yes");
    expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 1 });
  });
});

describe("a refused dish when Genie ends on a question of its own", () => {
  it("is not forgotten, and never makes a second question", async () => {
    const { customer, chat, ticket, bowl, salad, lassi } = await atTheSaladBar(450);
    await customer.call("add_to_cart", { dish_id: bowl });
    const asked = await chat.send("add the salad, and what is good to drink?", [
      add(salad),
      { say: "A lassi goes well with it. Want one?" },
    ]);
    expect(asked.says).not.toMatch(LIMIT_QUESTION);

    const reply = await chat.send("yes please", [addAll(lassi, salad), { say: "Here you go." }]);
    const prompt = JSON.stringify(reply.prompts);
    expect(prompt).toContain(
      `1 x [${salad}] is not on the ticket, because it goes over their limit`,
    );
    expect(reply.says).toContain(`${SALAD} would bring it to ₹766`);
    expect(await ticket()).toEqual({ [BOWL]: 1, [LASSI]: 1 });
  });
});

describe("the answer to a question about the limit", () => {
  it("is asked for again in fewer words when it could mean either", async () => {
    const { chat, ticket } = await askedAboutTwo();
    const again = await chat.send("its alright");
    expect(again.prompts).toHaveLength(0);
    expect(again.steps).toHaveLength(0);
    expect(again.says.trim()).toBe(`Shall I add ${SALAD} and ${CHAAT}, then?`);
    expect(await ticket()).toEqual({ [BOWL]: 1 });
    await chat.send("yes");
    expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 1, [CHAAT]: 1 });
  });

  it("is read by the model when it is unclear and the ticket has changed", async () => {
    const { chat, ticket, swapBowlForLassi } = await askedAboutTwo();
    await swapBowlForLassi();
    const reply = await chat.send("its alright", [{ say: "Tell me what to add." }]);
    expect(reply.prompts).toHaveLength(1);
    expect(await ticket()).toEqual({ [LASSI]: 1 });
  });

  it("adds nothing when the ticket changed, and asks with the new amounts", async () => {
    const { chat, ticket, swapBowlForLassi } = await askedAboutTwo();
    await swapBowlForLassi();
    const reply = await chat.send("yes");
    expect(reply.says).toContain(
      `${SALAD} and ${CHAAT} would bring it to ₹766, which is ₹366 over your ₹400 limit. Add both anyway?`,
    );
    expect(await ticket()).toEqual({ [LASSI]: 1 });
    await chat.send("yes");
    expect(await ticket()).toEqual({ [LASSI]: 1, [SALAD]: 1, [CHAAT]: 1 });
  });

  it("adds the rest when one dish is forbidden by now, and says why", async () => {
    const { customer, chat, ticket } = await askedAboutTwo();
    await addAllergens(db, customer.userId, ["tree nuts"]);
    const reply = await chat.send("yes");
    expect(await ticket()).toEqual({ [BOWL]: 1, [CHAAT]: 1 });
    expect(reply.says).toContain(`Added ${CHAAT}.`);
    expect(reply.says).toContain(`I could not add ${SALAD}. ${SALAD} lists tree nut.`);
    expect(reply.says).toContain(ORDER_QUESTION);
  });

  it("offers no order when nothing could be added", async () => {
    const { chat, ticket, salad, chaat, restaurantId } = await atTheSaladBar(100);
    await chat.send("both", [addAll(salad, chaat), { say: "Good picks." }]);
    await db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, restaurantId));
    const reply = await chat.send("yes");
    expect(reply.says).toContain(`I could not add ${CHAAT}.`);
    expect(reply.says).toContain("is closed");
    expect(reply.steps.map(({ tool }) => tool)).toEqual(["add_to_cart", "add_to_cart"]);
    expect(await ticket()).toEqual({});
  });

  it("lifts nothing when it is something else, but the model knows what was waiting", async () => {
    const { chat, ticket, salad, chaat } = await askedAboutTwo();
    const reply = await chat.send("just the salad then", [add(salad), { say: "Nice." }]);
    const situation = JSON.stringify(reply.prompts[0]?.prompt);
    expect(situation).toContain(`1 x [${salad}], 1 x [${chaat}]`);
    expect(situation).toContain(`[${salad}] ${SALAD} ₹338`);
    expect(reply.says).toContain(`${SALAD} would bring it to ₹676`);
    expect(await ticket()).toEqual({ [BOWL]: 1 });
  });
});

describe("a yes to going over the limit that asks for more", () => {
  const yesAndMore = "yes, and a lassi too";

  it("lets this turn's edits pass the limit, but not the user's allergies", async () => {
    const { customer, chat, ticket, salad, chaat, lassi } = await askedAboutTwo();
    await addAllergens(db, customer.userId, ["tree nuts"]);
    const reply = await chat.send(yesAndMore, [add(lassi), { say: "Cold and sweet." }]);
    expect(await ticket()).toEqual({ [BOWL]: 1, [CHAAT]: 1, [LASSI]: 1 });
    expect(reply.steps.map(({ code }) => code)).toEqual(["ALLERGEN_CONFLICT", null, null, null]);
    expect(reply.says).toContain(ORDER_QUESTION);

    const prompt = JSON.stringify(reply.prompts);
    expect(prompt).toContain(`They said yes to 1 x [${salad}], 1 x [${chaat}]`);
    expect(prompt).not.toMatch(/allow_over_budget|replace_cart/);
  });

  it("adds what they agreed to, even if the model forgets it", async () => {
    const { chat, ticket, lassi } = await askedAboutTwo();
    const reply = await chat.send(yesAndMore, [add(lassi), { say: "Cold and sweet." }]);
    expect(reply.says).toContain(`${SALAD} and ${CHAAT}`);
    expect(reply.says).toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 1, [CHAAT]: 1, [LASSI]: 1 });
  });

  it("leaves an agreed dish as the model set it", async () => {
    const { chat, ticket, salad, chaat } = await askedAboutTwo();
    await chat.send("yes, make it two", [
      { call: ["add_to_cart", { dish_id: salad, quantity: 2, mode: "set" }] },
      { call: ["add_to_cart", { dish_id: chaat, quantity: 2, mode: "set" }] },
      { say: "Two of each." },
    ]);
    expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 2, [CHAAT]: 2 });
  });

  it("lifts nothing once the ticket has changed", async () => {
    const { chat, ticket, salad, chaat, swapBowlForLassi } = await askedAboutTwo();
    await swapBowlForLassi();
    const reply = await chat.send(yesAndMore, [addAll(salad, chaat), { say: "Here." }]);
    expect(reply.says).toContain(`${SALAD} and ${CHAAT} would bring it to ₹766`);
    expect(await ticket()).toEqual({ [LASSI]: 1 });
  });

  it("stops counting when the ticket changes halfway", async () => {
    const { chat, ticket, salad, chaat, swapBowlForLassi } = await askedAboutTwo();
    let changed = false;
    const beforeCall: BeforeCall = async (tool) => {
      if (tool !== "add_to_cart" || changed) return;
      changed = true;
      await swapBowlForLassi();
    };
    const script = [addAll(salad, chaat), { say: "Here." }];
    const reply = await chat.send(yesAndMore, script, { beforeCall });
    expect(reply.says).toMatch(LIMIT_QUESTION);
    expect(await ticket()).toEqual({ [LASSI]: 1 });
  });
});

it("takes the same soft answer as a yes the second time", async () => {
  const { chat, ticket } = await askedAboutTwo();
  expect((await chat.send("its fine")).says).toMatch(/, then\?/);
  expect((await chat.send("its fine")).says).toContain(ORDER_QUESTION);
  expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 1, [CHAAT]: 1 });
});

describe("answers that are not a yes to everything", () => {
  it("adds only the dish they picked", async () => {
    const { chat, ticket } = await askedAboutTwo();
    const reply = await chat.send("yes, add the salad");
    expect(reply.prompts).toHaveLength(0);
    expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 1 });
    expect(reply.says).toContain("₹676");
  });

  it("adds nothing for them when they want another dish instead", async () => {
    const { chat, ticket, lassi } = await askedAboutTwo();
    await chat.send("ok add a lighter one", [add(lassi), { say: "Light." }]);
    expect((await ticket())[SALAD]).toBeUndefined();
    expect((await ticket())[CHAAT]).toBeUndefined();
  });

  it("does not empty a ticket for someone who wants both", async () => {
    const { customer, chat, ticket, bowl } = await atTheSaladBar();
    const [elsewhere = ""] = (await newRestaurant(db)).dishIds;
    await customer.call("add_to_cart", { dish_id: elsewhere });
    const before = await ticket();
    const asked = await chat.send("add a chicken bowl", [add(bowl), { say: "Good pick." }]);
    expect(asked.says).toMatch(/Shall I empty it and start again/);
    const again = await chat.send("add it too");
    expect(again.prompts).toHaveLength(0);
    expect(again.says).toMatch(/then\?/);
    expect(await ticket()).toEqual(before);
  });

  it("asks about the budget when the yes was only about a dish's price", async () => {
    const { chat, ticket, brownie, bowl } = await atTheSaladBar(400);
    await chat.send("a dessert under 150", [add(brownie), { say: "Rich." }]);
    const reply = await chat.send("yes, and a chicken bowl too", [add(bowl), { say: "Filling." }]);
    expect(reply.says).toContain(`${BOWL} would bring it to ₹522`);
    expect(await ticket()).toEqual({ [BROWNIE]: 1 });
  });

  it("takes the agreed dishes and holds the new one to its own limit", async () => {
    const { chat, ticket, brownie } = await askedAboutTwo();
    const reply = await chat.send("yes, and a dessert under 150", [
      add(brownie),
      { say: "Gooey." },
    ]);
    expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 1, [CHAAT]: 1 });
    expect(reply.says).toContain(`${BROWNIE} is ₹184, over the ₹150 you asked for`);
  });
});

describe("a limit the user changes", () => {
  it.each([
    "increase the limit to 1100 and add both",
    "make it 1100 then",
    "my limit is 1100 now",
    "forget the limit, add both",
    "I meant 400 each",
  ])("settles the question on %j", async (text) => {
    const { chat, ticket } = await askedAboutTwo();
    const reply = await chat.send(text);
    expect(reply.prompts).toHaveLength(0);
    expect(await ticket()).toEqual({ [BOWL]: 1, [SALAD]: 1, [CHAAT]: 1 });
    expect(reply.says).toContain(ORDER_QUESTION);
  });

  it.each(["make it 200", "increase the budget to 200", "my budget is 200"])(
    "settles a question about a dish's price on %j",
    async (text) => {
      const { chat, ticket, brownie } = await atTheSaladBar();
      await chat.send("a dessert under 150", [add(brownie), { say: "Rich." }]);
      const reply = await chat.send(text);
      expect(reply.says).toContain(ORDER_QUESTION);
      expect(await ticket()).toEqual({ [BROWNIE]: 1 });
    },
  );

  it.each([
    "go ahead and add the lassi",
    "yes and add the lassi",
    "forget the limit and add the lassi",
    "increase the limit to 500 and add the lassi",
  ])("does not ask again after %j", async (text) => {
    const { customer, chat, ticket, bowl, lassi } = await atTheSaladBar(400);
    await customer.call("add_to_cart", { dish_id: bowl });
    await chat.send("add a lassi", [add(lassi), { say: "Cold." }]);
    expect((await chat.send(text)).says).toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [BOWL]: 1, [LASSI]: 1 });
  });

  it.each([
    "my budget is 400",
    "my limit is 400",
    "limit 400 hai",
    "i can go up to 400",
    "no, my limit is 400",
  ])("holds the whole ticket to %j in answer to a dish's price", async (text) => {
    const { customer, chat, ticket, bowl, brownie } = await atTheSaladBar();
    await customer.call("add_to_cart", { dish_id: bowl });
    await chat.send("a dessert under 150", [add(brownie), { say: "Rich." }]);
    const reply = await chat.send(text, [add(brownie), { say: "Rich." }]);
    // One of them is Hinglish, and so is its answer.
    expect(reply.says).toMatch(/₹522.*₹400.*₹122|₹522.*₹122.*₹400/);
    expect(reply.says).toMatch(/anyway\?|Phir bhi add kar doon\?/);
    expect(await ticket()).toEqual({ [BOWL]: 1 });
  });

  it("does not settle it when the new limit is still too low", async () => {
    const { chat, ticket, salad, chaat } = await askedAboutTwo();
    const reply = await chat.send("make it 900", [addAll(salad, chaat), { say: "Both." }]);
    expect(reply.says).toMatch(LIMIT_QUESTION);
    expect((await ticket())[CHAAT]).toBeUndefined();
  });

  it("replaces the one for this meal", async () => {
    const { chat, ticket, bowl, lassi } = await atTheSaladBar();
    await chat.send("dinner under 400", [add(bowl), { say: "Filling." }]);
    const reply = await chat.send("make it 500 and add a lassi", [add(lassi), { say: "Cold." }]);
    expect(reply.says).toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [BOWL]: 1, [LASSI]: 1 });
  });

  it("is the one named in the question", async () => {
    const { chat, bowl, lassi } = await atTheSaladBar();
    await chat.send("dinner under 300", [add(lassi), { say: "Cold." }]);
    const reply = await chat.send("make it dinner under 350 instead, with the bowl", [
      add(bowl),
      { say: "Filling." },
    ]);
    expect(reply.says).toContain("₹428, which is ₹78 over your ₹350 limit");
  });

  it("trusts the model with words about money that code cannot read", async () => {
    const { chat, ticket, bowl, lassi } = await atTheSaladBar();
    await chat.send("dinner under 400", [add(bowl), { say: "Filling." }]);
    const reply = await chat.send("a hundred more on the limit is ok, add a lassi", [
      add(lassi, { max_total: 500 }),
      { say: "Cold." },
    ]);
    expect(reply.says).toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [BOWL]: 1, [LASSI]: 1 });
  });

  it("ends with an order from the ticket, outside the chat", async () => {
    const { customer, chat, ticket, bowl, lassi } = await atTheSaladBar();
    await chat.send("lunch under 200", [add(lassi), { say: "Cold." }]);
    const quote = await customer.call("preview_order", {});
    await customer.call("place_order", { confirmation_id: quote.confirmation_id });
    const next = await chat.send("get me a chicken bowl for my brother", [
      add(bowl),
      { say: "Filling." },
    ]);
    expect(next.says).toContain(ORDER_QUESTION);
    expect(await ticket()).toEqual({ [BOWL]: 1 });
  });
});

describe("a limit on one dish", () => {
  const askedAboutTheBrownie = async (budget?: number) => {
    const bar = await atTheSaladBar(budget);
    const asked = await bar.chat.send("a dessert under 150", [
      add(bar.brownie),
      { say: "Rich and gooey." },
    ]);
    return { ...bar, asked };
  };

  it("is asked about once, for that dish, and does not hold the next wish", async () => {
    const { customer, chat, ticket, brownie, salad, asked } = await askedAboutTheBrownie();
    expect(asked.says).toContain(`${BROWNIE} is ₹184, over the ₹150 you asked for. Add it anyway?`);
    expect((await chat.send("yes")).says).toContain(ORDER_QUESTION);
    const two = await chat.send("make it two", [
      add(brownie, { mode: "set", quantity: 2 }),
      { say: "Two." },
    ]);
    expect(two.says).not.toMatch(LIMIT_QUESTION);
    const more = await chat.send("and a salad", [add(salad), { say: "Fresh." }]);
    expect(more.says).not.toMatch(LIMIT_QUESTION);
    expect(await ticket()).toEqual({ [BROWNIE]: 2, [SALAD]: 1 });

    // It was never about the whole meal, so one yes orders.
    await chat.send("yes");
    expect(await ordersOf(customer)).toHaveLength(1);
  });

  it("still holds a swap", async () => {
    const { chat, ticket, brownie, salad } = await askedAboutTheBrownie();
    await chat.send("yes");
    const swap = await chat.send("swap it for something else", [
      add(salad, { replace_dish_id: brownie }),
      { say: "A salad would be lighter." },
    ]);
    expect(swap.says).toContain(`${SALAD} is ₹338, over the ₹150 you asked for.`);
    expect(await ticket()).toEqual({ [BROWNIE]: 1 });
    // The yes swaps, and says so.
    expect((await chat.send("yes")).says).toContain(`Swapped 1 x ${BROWNIE} for 1 x ${SALAD}.`);
    expect(await ticket()).toEqual({ [SALAD]: 1 });
  });

  it("is named together with the limit for the whole ticket", async () => {
    const { asked } = await askedAboutTheBrownie(100);
    expect(asked.says).toContain(
      `${BROWNIE} is ₹184, over the ₹150 you asked for. That would bring it to ₹184, which is ₹84 over your ₹100 limit. Add it anyway?`,
    );
  });

  it.each(["yes", "yes, and a lassi too"])(
    "names every dish that is too dear, and %j covers them all",
    async (answer) => {
      const { chat, ticket, brownie, salad, lassi } = await atTheSaladBar();
      const asked = await chat.send("a dessert under 150", [
        addAll(brownie, salad),
        { say: "Take your pick." },
      ]);
      expect(asked.says).toContain(
        `${BROWNIE} (₹184) and ${SALAD} (₹338) are over the ₹150 you asked for. Add both anyway?`,
      );
      // The model repeats what the yes has just added, and it must not count twice.
      const more = answer === "yes" ? {} : { [LASSI]: 1 };
      const script = answer === "yes" ? [] : [addAll(brownie, salad, lassi), { say: "Enjoy." }];
      const added = await chat.send(answer, script);
      expect(added.says).not.toMatch(LIMIT_QUESTION);
      expect(await ticket()).toEqual({ [BROWNIE]: 1, [SALAD]: 1, ...more });
    },
  );
});

it.each([
  ["the user's words hold", "dinner under 300"],
  ["only the model saw", "nothing pricey, 300 is plenty"],
])("does not ask twice about a limit %s, though the model repeats it", async (_, text) => {
  const { chat, ticket, bowl } = await atTheSaladBar();
  const asked = await chat.send(text, [add(bowl, { max_total: 300 }), { say: "Filling." }]);
  expect(asked.says).toMatch(LIMIT_QUESTION);
  await chat.send("yes");
  const more = await chat.send("make it two", [
    add(bowl, { mode: "set", quantity: 2, max_total: 300 }),
    { say: "Two." },
  ]);
  expect(more.says).not.toMatch(LIMIT_QUESTION);
  expect(more.says).toContain(ORDER_QUESTION);
  expect(await ticket()).toEqual({ [BOWL]: 2 });
});

describe("what the model gets", () => {
  it("starts with rules that never change, so they can be cached, then the situation", async () => {
    const chat = chatWith(await newCustomer(db, { budget: 400 }));
    const first = await chat.send("hi", [{ say: "Hello." }]);
    const second = await chat.send("something sweet", [{ say: "Sure." }]);
    const system = (reply: typeof first) =>
      reply.prompts[0]?.prompt.filter(({ role }) => role === "system") ?? [];
    expect(system(first)).toHaveLength(2);
    expect(system(second)[0]).toEqual(system(first)[0]);
    expect(JSON.stringify(system(first)[0])).not.toContain("₹400");
    expect(JSON.stringify(system(first)[1])).toContain("₹400");
  });

  it("never includes a way to spend money, or a confirmation id", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    const reply = await chat.send("wait, is it spicy?", [{ say: "Mild." }]);

    const prompt = JSON.stringify(reply.prompts);
    const [quote] = await db.select().from(quotes).where(eq(quotes.userId, customer.userId));
    expect(quote).toBeDefined();
    expect(prompt).not.toContain(quote?.id);
    expect(prompt).not.toMatch(/"name":"(place_order|preview_order)"/);
    expect(prompt).not.toMatch(/allow_over_budget|replace_cart/);
    // Code reads the price limit from the user's words, so the model has nothing to fill in.
    const edit = reply.prompts[0]?.tools?.find((tool) => tool.name === "add_to_cart");
    expect(JSON.stringify(edit)).not.toContain("max_price");

    const stored = await latestConversation(db, customer.userId);
    expect(JSON.stringify(stored)).not.toContain(quote?.id);
  });

  it("includes cancelling only when the user's own words ask for it", async () => {
    const customer = await newCustomer(db);
    const tools = async (text: string) => {
      const { prompts } = await chatWith(customer).send(text, [{ say: "Okay." }]);
      return prompts[0]?.tools?.map((tool) => tool.name) ?? [];
    };
    expect(await tools("something sweet")).not.toContain("cancel_order");
    expect(await tools("cancel my order")).toContain("cancel_order");
    expect(await tools("order cancel kar do")).toContain("cancel_order");
  });

  it.each([
    ["please cancel it", true],
    ["why can't I cancel my order?", true],
    ["don't cancel the dosa order, cancel the biryani one", true],
    ["nahi chahiye, cancel kar do", true],
    ["never mind cancel my order", true],
    ["I don't want it cancel it", true],
    ["I'm not hungry cancel it", true],
    ["please don't cancel my order", false],
    ["I don't want you to cancel my order", false],
    ["I do not want to cancel", false],
    ["no need to cancel", false],
    ["I won't cancel", false],
    ["you shouldn't cancel it", false],
    ["you didn't cancel my order", true],
    ["don't want my order cancelled", false],
    ["Do not cancel it", false],
    ["never cancel that", false],
    ["cancel mat karo", false],
    ["won't you cancel it?", true],
    ["why don't you cancel it", true],
    ["you won't cancel it, right?", false],
    ["don't you cancel it", false],
    ["don't you dare cancel it", false],
    ["did you cancel it?", false],
    ["did you not cancel it? please cancel it now", true],
    ["did you already cancel it?", false],
    ["did it get cancelled?", false],
    ["did my order get cancelled?", false],
    ["did my biryani order get cancelled?", false],
    ["was it cancelled?", false],
    ["is my order cancelled?", false],
    ["has the order already been cancelled?", false],
    ["What you did is wrong cancel it", true],
    ["you did order wrong cancel it", true],
    ["you did it wrong cancel it", true],
    ["you did it again cancel it", true],
    ["did u order cancel it", true],
    ["it is late get it cancelled", true],
    ["is my order late get it cancelled", true],
    ["I want it cancelled", true],
    ["is order cancel kar do", true],
    ["is order ko cancel karo", true],
    ["has it shipped? if not cancel it", true],
    ["You did not cancel it, please do", true],
    ["cancel nahi kiya abhi tak? karo", true],
    ["order cancel nahi hua", true],
    ["I never asked you to cancel", false],
    ["I did not ask you to cancel", false],
    ["cancel nahi karo", false],
    ["I didn't ask you to cancel", false],
    ["मत कैंसल करो", false],
    ["mat cancel karo", false],
    ["कैंसल करो", true],
    ["was it cancelled? if not, cancel it", true],
    ["cancel kyun nahi kar rahe", true],
    ["order cancel nahi karna", false],
  ])("reads %j as asking to cancel: %s", (text, asks) => expect(asksToCancel(text)).toBe(asks));

  it("allows one clarifying question in a row", async () => {
    const chat = chatWith(await newCustomer(db));
    const first = await chat.send("I'm hungry", [
      { call: ["ask_user", { question: "Light or filling?", options: ["Light", "Filling"] }] },
    ]);
    expect(first.says).toContain("Light or filling?");
    const second = await chat.send("Light", [{ say: "Here you go." }]);
    expect(second.prompts[0]?.tools?.map((tool) => tool.name)).not.toContain("ask_user");
  });

  it("writes dish names, not ids, in a question and its answers", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const reply = await chatWith(customer).send("something nice", [
      { call: ["search_restaurants", { max_price: 400 }] },
      {
        call: [
          "ask_user",
          {
            question: `Is [${dish.dish_id}] all right, or [D9999]?`,
            options: [`[${dish.dish_id}]`, "Something else"],
          },
        ],
      },
    ]);
    expect(reply.says).toContain(`Is ${dish.name} at ₹${dish.price} all right`);
    expect(JSON.stringify(reply.chunks)).not.toMatch(/\[D\d+/);
  });

  it("still knows the dishes its last question named", async () => {
    const customer = await newCustomer(db);
    const chat = chatWith(customer);
    const dish = await dishFor(customer, { max_price: 400 });
    // A real dish that no search has shown, so Genie may not name it now or later.
    const unseen = dish.dish_id === "D0001" ? "D0002" : "D0001";
    const question = `Is [${dish.dish_id}] all right, or [${unseen}]?`;
    await chat.send("something nice", [
      { call: ["search_restaurants", { max_price: 400 }] },
      { call: ["ask_user", { question, options: ["Yes", "Something else"] }] },
    ]);

    const reply = await chat.send("whatever you think is best", [
      { say: `Take [${dish.dish_id}], not [${unseen}].` },
    ]);
    expect(reply.says).toContain(`Take ${dish.name} at ₹${dish.price}, not .`);
    const situation = JSON.stringify(reply.prompts[0]?.prompt);
    expect(situation).toContain(`[${dish.dish_id}] ${dish.name} ₹${dish.price}`);
    expect(situation).not.toContain(`[${unseen}] `);
  });

  it("says what Genie did in earlier replies, so it does not doubt its own searches", async () => {
    const chat = chatWith(await newCustomer(db));
    const first = await chat.send("sushi?", [
      { call: ["search_restaurants", { query: "sushi" }] },
      { say: "No sushi in your city." },
    ]);
    expect(JSON.stringify(first.prompts[0]?.prompt)).not.toContain("Already done");
    const second = await chat.send("which is the quickest?", [{ say: "There is none." }]);
    expect(JSON.stringify(second.prompts[0]?.prompt)).toMatch(/Already done.*sushi/);
  });

  it("can still name the dish in an order that was cancelled", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    await chat.send("yes");
    const [order] = await ordersOf(customer);
    await customer.call("cancel_order", { order_id: order?.id ?? "" });
    const later = chatWith(customer);
    const reply = await later.send("was I charged?", [
      { say: `Your [${dish.dish_id}] order is cancelled.` },
    ]);
    expect(reply.says).toContain(`Your ${dish.name} at ₹${dish.price} order is cancelled.`);
  });

  it("cannot name a dish no tool returned", async () => {
    const reply = await chatWith(await newCustomer(db)).send("surprise me", [
      { say: "Try [D9999], it is great." },
    ]);
    expect(reply.says).not.toContain("D9999");
  });
});

describe("an allergy mentioned in chat", () => {
  it("goes on the profile, so the server refuses the dish from then on", async () => {
    const customer = await newCustomer(db);
    const reply = await chatWith(customer).send("I am allergic to peanuts", [
      { call: ["add_allergy", { allergens: ["peanuts"] }] },
      { say: "Noted on your profile." },
    ]);
    expect(reply.steps[0]).toMatchObject({ tool: "add_allergy", status: "done" });
    expect((await findProfile(db, customer.userId))?.allergens).toContain("peanut");
  });

  it("survives being mentioned in two chats at once", async () => {
    const customer = await newCustomer(db);
    const mention = (allergen: string) =>
      chatWith(customer).send(`I am allergic to ${allergen}`, [
        { call: ["add_allergy", { allergens: [allergen] }] },
        { say: "Noted." },
      ]);
    await Promise.all([mention("peanut"), mention("soy"), mention("egg")]);
    expect((await findProfile(db, customer.userId))?.allergens).toEqual(["egg", "peanut", "soy"]);
  });
});

describe("notes about taste", () => {
  it("are never kept out of the user's sight", async () => {
    const customer = await newCustomer(db);
    for (let n = 1; n <= 23; n += 1) await saveNote(db, customer.userId, `likes dish ${n}`);
    const visible = await listNotes(db, customer.userId);
    const kept = await db.select().from(memories).where(eq(memories.userId, customer.userId));
    expect(kept).toHaveLength(visible.length);
    expect(visible[0]?.note).toBe("likes dish 23");
  });
});

describe("when the database refuses what Genie saves", () => {
  const refusing = async <T>(table: string, customer: Customer, job: () => Promise<T>) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const [name, rule] = [`refuse_${randomUUID()}`, `user_id <> '${customer.userId}'`];
    await db.execute(
      sql.raw(`alter table ${table} add constraint "${name}" check (${rule}) not valid`),
    );
    try {
      return { reply: await job(), logged: inspect(log.mock.calls) };
    } finally {
      await db.execute(sql.raw(`alter table ${table} drop constraint "${name}"`));
      log.mockRestore();
    }
  };

  it("tells the model it failed, but not the query, the values or the user", async () => {
    const customer = await newCustomer(db);
    const { reply, logged } = await refusing("memories", customer, () =>
      chatWith(customer).send("I love smoky food", [
        { call: ["remember", { note: "loves smoky food" }] },
        { say: "Hm." },
      ]),
    );
    const heard = JSON.stringify(reply.prompts[1]?.prompt.at(-1));
    expect(heard).toContain("Do not say that it was done");
    for (const seen of [heard, logged, JSON.stringify(reply.chunks)]) {
      expect(seen).not.toMatch(/insert into|params/i);
      expect(seen).not.toContain(customer.userId);
    }
    expect(logged).toContain("violates check constraint");
    expect(logged).not.toContain("smoky");
    expect(reply.steps).toMatchObject([{ tool: "remember", status: "refused", code: "INTERNAL" }]);
  });

  it("says an allergy was not saved, and does not offer to order", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const allergy: Step = { call: ["add_allergy", { allergens: ["peanuts"] }] };
    const chat = chatWith(customer);
    const { reply } = await refusing("profiles", customer, () =>
      chat.send("I am allergic to peanuts. Add this", [
        allergy,
        add(dish.dish_id),
        { say: "Done, peanuts are off the menu." },
      ]),
    );
    expect(reply.steps[0]).toMatchObject({ tool: "add_allergy", status: "refused" });
    expect(reply.says).toContain("I could not save that allergy");
    expect(reply.says).not.toContain("Shall I place the order?");
    expect(await chat.send("yes", [{ say: "Yes to what?" }])).toMatchObject({ steps: [] });
    expect(await ordersOf(customer)).toHaveLength(0);

    const retry = await chat.send("try again", [allergy, { say: "Saved now." }]);
    expect(retry.says).not.toContain("could not save");
    expect((await findProfile(db, customer.userId))?.allergens).toContain("peanut");
  });
});

describe("an allergy the model could not save", () => {
  const nine = Array.from({ length: 9 }, (_, n) => `fruit ${n}`);
  const tooMany = Array.from({ length: 21 }, (_, n) => `fruit ${n}`);

  it("takes nine at once", async () => {
    const customer = await newCustomer(db);
    await chatWith(customer).send("allergic to all of these", [
      { call: ["add_allergy", { allergens: nine }] },
      { say: "Noted." },
    ]);
    expect((await findProfile(db, customer.userId))?.unverifiableAllergens).toHaveLength(9);
  });

  it.each([{ allergens: tooMany }, { allergens: "peanuts" }, { allergens: ["p".repeat(41)] }, {}])(
    "says so when the call itself is wrong, and does not offer to order (%#)",
    async (input) => {
      const customer = await newCustomer(db);
      const dish = await dishFor(customer, { max_price: 400 });
      const reply = await chatWith(customer).send("allergic. Add this", [
        { call: ["add_allergy", input] },
        add(dish.dish_id),
        { call: ["offer_order", {}] },
      ]);
      expect(reply.steps[0]).toMatchObject({ tool: "add_allergy", status: "refused" });
      expect(reply.says).toContain("I could not save that allergy");
      expect(reply.says).not.toContain("Shall I place the order?");
    },
  );

  it("drops the warning once another try saves it", async () => {
    const customer = await newCustomer(db);
    const reply = await chatWith(customer).send("allergic to peanuts", [
      { call: ["add_allergy", { allergens: "peanuts" }] },
      { call: ["add_allergy", { allergens: ["peanuts"] }] },
      { say: "Noted." },
    ]);
    expect(reply.says).not.toContain("could not save");
  });

  const treeNuts = "tree nuts (almonds, cashews, walnuts, pistachios)";
  const fruits = "kiwi, mango, dragon fruit, lychee and guava";
  const allergy = (...allergens: string[]): Call => ["add_allergy", { allergens }];

  it.each([
    ["before", [allergy(treeNuts), allergy("peanut")]],
    ["after", [allergy("peanut"), allergy(treeNuts)]],
  ])("is not forgotten when another is saved %s it", async (_, calls) => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const reply = await chatWith(customer).send("allergic to peanuts and tree nuts. Add this", [
      { calls },
      add(dish.dish_id),
      { call: ["offer_order", {}] },
    ]);
    expect((await findProfile(db, customer.userId))?.allergens).toEqual(["peanut"]);
    expect(reply.says).toContain("I could not save that allergy");
    expect(reply.says).not.toContain("Shall I place the order?");
  });

  it.each([
    [treeNuts, ["tree nuts"], true],
    [fruits, ["kiwi", "mango", "dragon fruit", "lychee", "guava"], true],
    [fruits, ["kiwi", "mango", "dragon fruit", "lychee"], false],
  ])("counts %j as saved once %j are: %s", async (phrase, words, saved) => {
    const reply = await chatWith(await newCustomer(db)).send("I have allergies", [
      { call: allergy(phrase) },
      { call: allergy(...words) },
      { say: "Noted." },
    ]);
    expect(reply.says.includes("could not save")).toBe(!saved);
  });

  it("reads only the allergies in a call that says more than it should", async () => {
    const reply = await chatWith(await newCustomer(db)).send("I have allergies", [
      { call: ["add_allergy", { allergens: "peanut", source: "the user said so" }] },
      { call: ["add_allergy", { allergens: ["peanut"], severity: "high" }] },
      { say: "Noted." },
    ]);
    expect(reply.says).not.toContain("could not save");
  });

  it.each([{}, { allergens: [] }, '{"allergens":["peanut","tr'])(
    "keeps the warning when nobody can tell which it was (%#)",
    async (input) => {
      const reply = await chatWith(await newCustomer(db)).send("I have allergies", [
        { call: ["add_allergy", input] },
        { call: allergy("peanut") },
        { say: "Noted." },
      ]);
      expect(reply.says).toContain("I could not save that allergy");
    },
  );

  it("does not offer to order when the model is cut off while saving one", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const reply = await chatWith(customer).send("Add this. I am allergic to peanuts", [
      add(dish.dish_id),
      { cutOff: "add_allergy" },
    ]);
    expect(reply.says).toContain("I could not save that allergy");
    expect(reply.says).not.toContain("Shall I place the order?");
    log.mockRestore();
  });

  it("remembers that one was cut off when a second model takes over", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const reply = await chatWith(customer).send("I am allergic to mango and peanut. Add this", [
      [{ cutOff: "add_allergy" }],
      [{ call: allergy("peanut") }, add(dish.dish_id), { say: "Added." }],
    ]);
    expect(reply.says).toContain("I could not save that allergy");
    expect(reply.says).not.toContain("Shall I place the order?");
    log.mockRestore();
  });

  it("does not pass as a note about taste", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const noted: Step = { call: ["remember", { note: "user is allergic to mango" }] };
    const reply = await chatWith(customer).send("I am allergic to mango. Add this", [
      noted,
      add(dish.dish_id),
      { say: "Added." },
    ]);
    expect(await listNotes(db, customer.userId)).toHaveLength(0);
    expect(reply.says).toContain("I could not save that allergy");
    expect(reply.says).not.toContain("Shall I place the order?");

    const corrected = await chatWith(customer).send("I am allergic to mango", [
      noted,
      { call: allergy("mango") },
      { say: "Noted." },
    ]);
    expect(corrected.says).not.toContain("could not save");
    expect((await findProfile(db, customer.userId))?.unverifiableAllergens).toEqual(["mango"]);
  });

  it("is not forgotten as a note when another allergy is saved", async () => {
    const customer = await newCustomer(db);
    const noted: Call = ["remember", { note: "allergic to peanuts" }];
    const reply = await chatWith(customer).send("I cannot have peanuts or dairy", [
      { call: noted },
      { call: allergy("dairy") },
      { say: "Noted." },
    ]);
    expect(reply.says).toContain("I could not save that allergy");

    const again = await chatWith(customer).send("peanuts, I said", [
      { call: allergy("peanuts") },
      { call: noted },
      { say: "Noted." },
    ]);
    expect(again.says).not.toContain("could not save");
  });

  it("is not suspected when a note says there is none", async () => {
    const customer = await newCustomer(db);
    const reply = await chatWith(customer).send("no allergies, I love spice", [
      { call: ["remember", { note: "no allergies, loves spice" }] },
      { say: "Noted." },
    ]);
    expect(reply.says).not.toContain("could not save");
    expect(await listNotes(db, customer.userId)).toHaveLength(1);
  });

  it("drops the warning when the second try uses another word for it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const customer = await newCustomer(db);
    const name = `refuse_${randomUUID()}`;
    const refuse = `add constraint "${name}" check (user_id <> '${customer.userId}') not valid`;
    await db.execute(sql.raw(`alter table profiles ${refuse}`));
    const allow = () =>
      db.execute(sql.raw(`alter table profiles drop constraint if exists "${name}"`));
    try {
      const reply = await chatWith(customer).send(
        "allergic to prawns",
        [
          { call: ["add_allergy", { allergens: ["prawns"] }] },
          { call: ["search_restaurants", {}] },
          { call: ["add_allergy", { allergens: ["shellfish"] }] },
          { say: "Noted." },
        ],
        {
          beforeCall: async (tool) => {
            if (tool === "search_restaurants") await allow();
          },
        },
      );
      expect(reply.steps.map((step) => step.status)).toEqual(["refused", "done", "done"]);
      expect(reply.says).not.toContain("could not save");
    } finally {
      await allow();
      log.mockRestore();
    }
  });
});

describe("a closed tab", () => {
  const SLOW_MS = 40;
  const words = (delta: string): LanguageModelV4StreamPart[] => [
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta },
  ];
  const allergy: Step = { call: ["add_allergy", { allergens: ["peanuts"] }] };

  function openTab() {
    const tab = new AbortController();
    const leave = () => tab.abort();
    /** Leaves while this tool is at work, which then takes a moment longer. */
    const during = (tool: ToolName): BeforeCall => {
      return async (name) => {
        if (name !== tool) return;
        leave();
        await sleep(SLOW_MS);
      };
    };
    return { signal: tab.signal, leave, during };
  }

  /** Runs this before the database's nth transaction. In a turn with a model, the second saves. */
  const beforeTransaction = (nth: number, job: () => Promise<void>): typeof db => {
    let seen = 0;
    return new Proxy(db, {
      get(target, key) {
        if (key !== "transaction") return Reflect.get(target, key);
        return async (...args: Parameters<typeof db.transaction>) => {
          seen += 1;
          if (seen === nth) await job();
          return target.transaction(...args);
        };
      },
    });
  };

  /** What someone who comes back finds, as opposed to what was sent to a browser that had left. */
  async function lastStored(customer: Customer) {
    const reply = (await latestConversation(db, customer.userId))?.messages.at(-1);
    const parts = reply?.parts ?? [];
    return {
      id: reply?.id ?? null,
      role: reply?.role,
      says: parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n"),
      steps: parts.flatMap((part) => (part.type === "data-step" ? [part.data] : [])),
      orders: parts.filter((part) => part.type === "data-order"),
    };
  }

  /** Providers refuse a conversation with an empty message in it. */
  async function expectToCarryOn(chat: ReturnType<typeof chatWith>) {
    const next = await chat.send("are you there?", [{ say: "Yes, I am here." }]);
    expect(next.says).toContain("Yes, I am here.");
    for (const { role, content } of next.prompts[0]?.prompt ?? []) {
      expect(content, role).not.toEqual([{ type: "text", text: "" }]);
    }
  }

  it("stops the model, and the conversation carries on", async () => {
    const customer = await newCustomer(db);
    const chat = chatWith(customer);
    const { signal, leave } = openTab();
    const reply = await chat.send(
      "something sweet",
      [[{ leaves: leave, during: words("Let me ") }], [{ say: "A second model." }]],
      { signal },
    );
    expect(reply.prompts).toHaveLength(1);
    expect(await lastStored(customer)).toMatchObject({ role: "assistant" });
    await expectToCarryOn(chat);
  });

  it("says something in the stored reply when the model had not begun", async () => {
    const customer = await newCustomer(db);
    const chat = chatWith(customer);
    const { signal, leave } = openTab();
    await chat.send("something sweet", [{ leaves: leave, during: [] }], { signal });
    expect((await lastStored(customer)).says).not.toBe("");
    await expectToCarryOn(chat);
  });

  it("does not start a model when it closed before that", async () => {
    const customer = await newCustomer(db);
    const chat = chatWith(customer);
    const { signal, during } = openTab();
    const reply = await chat.send("something sweet", [{ say: "Hello." }], {
      signal,
      beforeCall: during("view_cart"),
    });
    expect(reply.prompts).toHaveLength(0);
    await expectToCarryOn(chat);
  });

  it("lets a tool call finish and stores how it ended, without another model call", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    const { signal, during } = openTab();
    const reply = await chat.send("add it", [add(dish.dish_id), { say: "Added." }], {
      signal,
      beforeCall: during("add_to_cart"),
    });
    expect(reply.prompts).toHaveLength(1);
    expect((await customer.call("view_cart", {})).items).toMatchObject([{ dish_id: dish.dish_id }]);
    expect((await lastStored(customer)).steps).toMatchObject([
      { tool: "add_to_cart", status: "done" },
    ]);

    await chat.send("yes", [{ say: "Yes to what?" }]);
    expect(await ordersOf(customer)).toHaveLength(0);
    await expectToCarryOn(chat);
  });

  it("stores an order that was being placed, and does not place it twice", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    const { signal, during } = openTab();
    await chat.send("yes", [], { signal, beforeCall: during("place_order") });

    const [order, ...more] = await ordersOf(customer);
    expect(more).toEqual([]);
    const stored = await lastStored(customer);
    expect(stored.says).toMatch(/^Ordered\./);
    expect(stored.orders).toMatchObject([{ data: { order_id: order?.id } }]);

    await chat.send("yes", [{ say: "It is on its way." }]);
    expect(await ordersOf(customer)).toHaveLength(1);
    await expectToCarryOn(chat);
  });

  it("does not let a yes answer a question that never reached it", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const quantity = Math.ceil(2_100 / dish.price);
    const chat = chatWith(customer);
    await chat.send("a lot of it", [add(dish.dish_id, { quantity }), { say: "Added." }]);
    const { signal, during } = openTab();
    await chat.send("yes", [], { signal, beforeCall: during("place_order") });

    // Stop was pressed, so half the reply is still on screen. The second question is not.
    await chat.send("yes", [{ say: "Yes to what?" }]);
    expect(await ordersOf(customer)).toHaveLength(0);
  });

  it("asks that question of someone who comes back and reads it", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const quantity = Math.ceil(2_100 / dish.price);
    const chat = chatWith(customer);
    await chat.send("a lot of it", [add(dish.dish_id, { quantity }), { say: "Added." }]);
    const { signal, during } = openTab();
    await chat.send("yes", [], { signal, beforeCall: during("place_order") });

    const { id, says } = await lastStored(customer);
    expect(says).toMatch(/second yes/);
    await chat.send("yes", [], { replyTo: id });
    expect(await ordersOf(customer)).toHaveLength(1);
  });

  it("still saves an allergy it was saving", async () => {
    const customer = await newCustomer(db);
    const chat = chatWith(customer);
    const { signal, leave } = openTab();
    const reply = await chat.send("allergic to peanuts", [allergy, { say: "Noted." }], {
      signal,
      db: beforeTransaction(2, async () => {
        leave();
        await sleep(SLOW_MS);
      }),
    });
    expect(reply.prompts).toHaveLength(1);
    expect((await findProfile(db, customer.userId))?.allergens).toEqual(["peanut"]);
    const stored = await lastStored(customer);
    expect(stored.steps).toMatchObject([{ tool: "add_allergy", status: "done" }]);
    expect(stored.says).not.toContain("could not save");
    await expectToCarryOn(chat);
  });

  it("warns in the stored reply about an allergy that could not be saved", async () => {
    const customer = await newCustomer(db);
    const chat = chatWith(customer);
    const { signal, leave } = openTab();
    await chat.send("allergic to peanuts", [allergy, { say: "Noted." }], {
      signal,
      db: beforeTransaction(2, async () => {
        leave();
        await sleep(SLOW_MS);
        throw new Error("No connection");
      }),
    });
    const stored = await lastStored(customer);
    expect(stored.steps).toMatchObject([{ tool: "add_allergy", status: "refused" }]);
    expect(stored.says).toContain("I could not save that allergy");
    await expectToCarryOn(chat);
  });

  it.each<[string, LanguageModelV4StreamPart[]]>([
    ["being named", [{ type: "tool-input-start", id: "c", toolName: "add_allergy" }]],
    [
      "named",
      [
        {
          type: "tool-call",
          toolCallId: "c",
          toolName: "add_allergy",
          input: '{"allergens":["peanuts"]}',
        },
      ],
    ],
  ])("warns about an allergy that was only %s", async (_, during) => {
    const customer = await newCustomer(db);
    const { signal, leave } = openTab();
    await chatWith(customer).send("allergic to peanuts", [{ leaves: leave, during }], { signal });
    expect((await lastStored(customer)).says).toContain("I could not save that allergy");
  });
});

describe("when the model lets us down", () => {
  it("tries the second model if the first did nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reply = await chatWith(await newCustomer(db)).send("hi", [
      ["fail", "fail"],
      [{ say: "Hello, what are you hungry for?" }],
    ]);
    expect(reply.says).toContain("Hello");
  });

  it("says so and points to Explore when every model fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reply = await chatWith(await newCustomer(db)).send("hi", ["fail", "fail"]);
    expect(reply.chunks.some((chunk) => chunk.type === "data-offline")).toBe(true);
  });

  it("still asks for the go-ahead if the model dies after filling the ticket", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const reply = await chatWith(customer).send("add it", [add(dish.dish_id), "fail", "fail"]);
    expect(reply.says).toMatch(/Shall I place the order\?/);
  });

  it("stops calling the model once the day's messages are used up", async () => {
    const limits = { user: 1, total: 1_000_000 };
    const chat = chatWith(await newCustomer(db));
    await chat.send("hi", [{ say: "Hello." }], { limits });
    const reply = await chat.send("hi again", [], { limits });
    expect(reply.prompts).toHaveLength(0);
    expect(reply.chunks).toContainEqual(
      expect.objectContaining({ type: "data-offline", data: { reason: "limit" } }),
    );
  });
});

describe("the daily limits", () => {
  const modelMessages = async (customer: Customer) => {
    const rows = await db
      .select({ asked: messages.askedModel })
      .from(messages)
      .innerJoin(conversations, eq(messages.conversationId, conversations.id))
      .where(eq(conversations.userId, customer.userId));
    return rows.filter(({ asked }) => asked).length;
  };

  it("do not count refused messages, so one person cannot use up everyone's share", async () => {
    const customer = await newCustomer(db);
    const chat = chatWith(customer);
    const limits = { user: 2, total: 1_000_000 };
    for (let n = 0; n < 2; n += 1) await chat.send("hi", [{ say: "Hello." }], { limits });
    for (let n = 0; n < 5; n += 1) await chat.send("hi", [], { limits });
    expect(await modelMessages(customer)).toBe(2);
  });

  it("do not count a plain yes, because no model reads it", async () => {
    const customer = await newCustomer(db);
    const dish = await dishFor(customer, { max_price: 400 });
    const chat = chatWith(customer);
    await chat.send("add it", [add(dish.dish_id), { say: "Added." }]);
    await chat.send("yes");
    expect(await modelMessages(customer)).toBe(1);
  });

  it("do not count a message the provider turned away, because it cost nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const customer = await newCustomer(db);
    await chatWith(customer).send("hi", ["turned away", "turned away"]);
    expect(await modelMessages(customer)).toBe(0);
    // This one broke after it was accepted, so it may be on the bill.
    await chatWith(customer).send("hi", ["fail", "fail"]);
    expect(await modelMessages(customer)).toBe(1);
  });

  it("hold when messages arrive together", async () => {
    const customer = await newCustomer(db);
    const limits = { user: 3, total: 1_000_000 };
    await Promise.all(
      Array.from({ length: 8 }, () =>
        chatWith(customer).send("hi", [{ say: "Hello." }], { limits }),
      ),
    );
    expect(await modelMessages(customer)).toBe(3);
  });
});

describe("conversations", () => {
  it("cannot be opened by someone else, and take each message once", async () => {
    const [mine, theirs] = [await newCustomer(db), await newCustomer(db)];
    const request = {
      conversation_id: randomUUID(),
      message: { id: randomUUID(), text: "hi" },
      reply_to: null,
    };
    await openTurn(db, mine.userId, request);
    await expect(openTurn(db, mine.userId, request)).rejects.toMatchObject({
      code: "DUPLICATE_MESSAGE",
    });
    await expect(
      openTurn(db, theirs.userId, { ...request, message: { id: randomUUID(), text: "hi" } }),
    ).rejects.toMatchObject({ code: "CONVERSATION_NOT_FOUND" });
  });

  it("come back as they were shown", async () => {
    const customer = await newCustomer(db);
    const chat = chatWith(customer);
    await chat.send("hi", [{ say: "Hello there." }]);
    const stored = await latestConversation(db, customer.userId);
    const texts = stored?.messages.map((message: GenieMessage) =>
      message.parts.map((part) => (part.type === "text" ? part.text : "")).join(""),
    );
    expect(texts).toEqual(["hi", "Hello there."]);
  });

  it("carry the server's time, live and stored, because the browser's clock may be wrong", async () => {
    const customer = await newCustomer(db);
    const { chunks } = await chatWith(customer).send("hi", [{ say: "Hello there." }]);
    const start = chunks.find((chunk) => chunk.type === "start");
    const live = start?.type === "start" ? start.messageMetadata?.at : undefined;
    const stored = await latestConversation(db, customer.userId);
    const [asked, answered] = stored?.messages.map(({ metadata }) => metadata?.at ?? "") ?? [];
    expect(live).toBe(asked);
    // Until the finish arrives, nobody can say that the whole reply is on screen.
    expect(start).toMatchObject({ messageMetadata: { unfinished: true } });
    expect(chunks.at(-1)).toMatchObject({ messageMetadata: { unfinished: false } });
    expect(Date.parse(answered ?? "")).toBeGreaterThanOrEqual(Date.parse(asked ?? ""));
  });
});
