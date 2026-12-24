import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Cart, ToolInput } from "@/contract/tools";
import { paiseToRupees } from "@/domain/money";
import type { Db } from "../db/client";
import { dishes, type OpenQuestion, restaurants } from "../db/schema";
import type { Lines } from "./lines";
import type { ToolRefusal } from "./toolbox";

/** Edits only the user can allow, and the words that ask about them (ADR 8). */

export type CartEdit = ToolInput<"add_to_cart">;
export type PendingQuestion = Extract<OpenQuestion, { edits: CartEdit[] }>;

interface Place {
  id: string;
  name: string;
}
type Held =
  /** `limits` are those for the whole ticket that the service named. */
  | { kind: "over_budget"; edits: CartEdit[]; limits: number[] }
  | { kind: "replace_cart"; edits: CartEdit[]; from: Place; to: Place };

const overBudgetDetails = z.object({ limit: z.number(), limit_source: z.string().nullish() });
const differentRestaurantDetails = z.object({
  cart_restaurant_id: z.string(),
  cart_restaurant_name: z.string(),
  requested_restaurant_id: z.string(),
  requested_restaurant_name: z.string(),
});

export function withoutPermissions({
  allow_over_budget: _,
  replace_cart: __,
  ...edit
}: CartEdit): CartEdit {
  return edit;
}

function readRefusal(edit: CartEdit, { code, details }: ToolRefusal): Held | null {
  const bare = withoutPermissions(edit);
  if (code === "BUDGET_EXCEEDED") {
    const { limit, limit_source } = overBudgetDetails.parse(details);
    return {
      kind: "over_budget",
      // The limit is only looked at once the other restaurant's dishes may go, so that yes was used.
      edits: [edit.replace_cart ? { ...bare, replace_cart: true } : bare],
      limits: limit_source === "dish" ? [] : [limit],
    };
  }
  if (code === "DIFFERENT_RESTAURANT") {
    const to = differentRestaurantDetails.parse(details);
    return {
      kind: "replace_cart",
      edits: [bare],
      from: { id: to.cart_restaurant_id, name: to.cart_restaurant_name },
      to: { id: to.requested_restaurant_id, name: to.requested_restaurant_name },
    };
  }
  return null;
}

/** Collects the edits refused together, which means in one step of the model. */
export class PendingEdits {
  held: Held | null = null;
  #heldIn = 0;
  #step = 0;

  nextStep(): void {
    this.#step += 1;
  }

  /** A dish that goes on in a later step is there instead of the ones refused before it. */
  succeeded(): void {
    if (this.#heldIn < this.#step) this.held = null;
  }

  /** Returns whether the user will be asked about it. One question can only cover one kind. */
  refused(edit: CartEdit, refusal: ToolRefusal): boolean {
    const next = readRefusal(edit, refusal);
    if (!next) return false;
    const { held } = this;
    if (!held || this.#heldIn < this.#step) {
      this.held = next;
      this.#heldIn = this.#step;
      return true;
    }
    if (held.kind === "over_budget" && next.kind === "over_budget") {
      held.limits.push(...next.limits);
    } else if (
      held.kind !== "replace_cart" ||
      next.kind !== "replace_cart" ||
      held.to.id !== next.to.id
    ) {
      return false;
    }
    held.edits.push(...next.edits);
    return true;
  }
}

/** Each dish once, with how many of it the edits ask for. */
function countDishes(edits: CartEdit[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { dish_id, quantity = 1, mode } of edits) {
    counts.set(dish_id, (mode === "set" ? 0 : (counts.get(dish_id) ?? 0)) + quantity);
  }
  return counts;
}

/** The dishes a question about these edits names, in its order. */
export const dishesAsked = (edits: CartEdit[], facts: Facts) =>
  [...countDishes(edits)].map(([id, quantity]) => ({
    id,
    quantity,
    name: facts.get(id)?.name ?? "",
  }));

type Facts = Map<string, { name: string; price: number; restaurant: Place }>;

/** From the catalogue, because the model can add a dish this turn never looked up. */
export async function findDishes(db: Db, edits: Pick<CartEdit, "dish_id">[]): Promise<Facts> {
  const rows = await db
    .select({
      id: dishes.id,
      name: dishes.name,
      pricePaise: dishes.pricePaise,
      restaurant: { id: restaurants.id, name: restaurants.name },
    })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(
      inArray(
        dishes.id,
        edits.map(({ dish_id }) => dish_id),
      ),
    );
  return new Map(
    rows.map(({ id, name, pricePaise, restaurant }) => [
      id,
      { name, price: paiseToRupees(pricePaise), restaurant },
    ]),
  );
}

/** What the ticket would cost with these edits, and which limits that breaks. */
export function overruns(edits: CartEdit[], limits: number[], cart: Cart, facts: Facts) {
  const { budget, restaurant } = cart;
  const startsOver = edits.some(
    ({ dish_id, replace_cart }) =>
      replace_cart && restaurant?.restaurant_id !== facts.get(dish_id)?.restaurant.id,
  );
  // A friend's dishes do not count towards the user's limit.
  const own = startsOver ? [] : cart.items.filter((item) => item.for === undefined);
  const lines = new Map(own.map((item) => [item.dish_id, item.line_total]));
  const priceOf = (id: string) => facts.get(id)?.price ?? 0;
  const dear = edits.filter(
    ({ dish_id, max_price }) =>
      max_price !== undefined && !lines.has(dish_id) && priceOf(dish_id) > max_price,
  );
  for (const { dish_id, quantity = 1, mode, replace_dish_id } of edits) {
    if (replace_dish_id) lines.delete(replace_dish_id);
    const before = mode === "set" ? 0 : (lines.get(dish_id) ?? 0);
    lines.set(dish_id, before + quantity * priceOf(dish_id));
  }
  const total = [...lines.values()].reduce((sum, line) => sum + line, 0);
  const stated = edits.flatMap(({ max_total }) => max_total ?? []);
  // Starting over, or a new limit, drops what they said before, but not the budget on their profile.
  const stands =
    startsOver || stated.length > 0 ? budget.source === "profile" : !budget.over_budget_accepted;
  const limit = Math.min(
    ...limits,
    ...stated,
    ...(stands && budget.limit !== null ? [budget.limit] : []),
  );
  return { dear, total, limit: total > limit ? limit : null };
}

/** The same sentence twice: with names for the user, and with ids for the model's memory of it. */
export interface Said {
  shown: string;
  forModel: string;
}

/** Names are catalogue data, so the model is only ever told the ids. */
export class Wording {
  private constructor(
    private readonly lines: Lines,
    private readonly facts: Facts,
  ) {}

  static async about(db: Db, edits: CartEdit[], lines: Lines): Promise<Wording> {
    return new Wording(lines, await findDishes(db, edits));
  }

  ask(held: Held, cart: Cart): Said {
    const { lines, facts } = this;
    const { edits } = held;
    if (held.kind === "replace_cart") {
      return this.#say(edits, (names, place) =>
        // With more names than this, nobody reads to the question mark.
        lines.askReplaceCart(place(held.from), place(held.to), names.length > 2 ? [] : names),
      );
    }
    const { dear, total, limit } = overruns(edits, held.limits, cart, facts);
    const allDear = dear.length === edits.length;
    // The ticket got smaller in the meantime, so there are no amounts to warn about.
    if (limit === null && !allDear) return this.askAgain(held);

    const dearest = countDishes(dear);
    return this.#say(edits, (names, _, nameOf) =>
      [
        dear[0]?.max_price !== undefined &&
          lines.overPrice(
            [...dearest].map(([id, quantity]) => ({
              name: nameOf(id),
              quantity,
              price: facts.get(id)?.price ?? 0,
            })),
            dear[0].max_price,
          ),
        limit !== null && lines.overTotal(allDear ? [] : names, { total, limit }),
        lines.addAnyway(names.length),
      ]
        .filter(Boolean)
        .join(" "),
    );
  }

  /** The same question in fewer words, for an answer that could mean yes or no. */
  askAgain({ kind, edits }: Pick<PendingQuestion, "kind" | "edits">): Said {
    const to = this.facts.get(edits[0]?.dish_id ?? "")?.restaurant;
    return this.#say(edits, (names, place) =>
      kind === "replace_cart" && to
        ? this.lines.startOverThen(place(to), names)
        : this.lines.addThen(names),
    );
  }

  added(edits: CartEdit[]): Said {
    return this.#say(edits, (names) => this.lines.added(names));
  }

  notAdded(edit: CartEdit, why: string): Said {
    return this.#say([edit], (names) => this.lines.notAdded(names, why));
  }

  #say(
    edits: CartEdit[],
    write: (
      names: string[],
      place: (place: Place) => string,
      nameOf: (id: string) => string,
    ) => string,
  ): Said {
    const { unnamedDish } = this.lines;
    const counted = (nameOf: (id: string) => string) =>
      [...countDishes(edits)].map(([id, n]) => (n === 1 ? nameOf(id) : `${n} × ${nameOf(id)}`));
    const byName = (id: string) => this.facts.get(id)?.name ?? unnamedDish;
    const byId = (id: string) => `[${id}]`;
    return {
      shown: write(counted(byName), ({ name }) => name, byName),
      forModel: write(counted(byId), ({ id }) => id, byId),
    };
  }
}
