import type { Cart, ToolInput } from "@/contract/tools";
import { mentionsLimit, statedLimit } from "./stated-limit";
import type { OpenTurn } from "./store";

type CartEdit = ToolInput<"add_to_cart">;

interface Stated {
  rupees: number;
  /** This very message says so. */
  fresh: boolean;
}

/** What the user's own words since their last order allow (ADR 8). */
export interface StatedLimits {
  meal: Stated | null;
  /** `used` once a dish has gone on the ticket since. The next one is a new wish. */
  dish: (Stated & { used: boolean }) | null;
  /** They said something about a limit after these, and code could not tell what. */
  unread: boolean;
}

/** "Make it 500" does not say which limit. The one closest to it is the likeliest. */
function closest({ meal, dish }: StatedLimits, rupees: number): "meal" | "dish" {
  const distance = (limit: Stated | null) =>
    limit ? Math.abs(limit.rupees - rupees) : Number.POSITIVE_INFINITY;
  return distance(dish) < distance(meal) ? "dish" : "meal";
}

/** An order ends the meal, wherever it was placed, and the limits for it end too. */
export function readLimits(history: OpenTurn["history"], lastOrder: Date | null): StatedLimits {
  const none = (): StatedLimits => ({ meal: null, dish: null, unread: false });
  let limits = none();
  for (const [index, { role, text, parts, at }] of history.entries()) {
    if (lastOrder && at <= lastOrder) continue;
    const stated = role === "user" ? statedLimit(text) : null;
    if (stated) {
      const { rupees, per } = stated;
      const limit = { rupees, fresh: index === history.length - 1 };
      if ((per === "same" ? closest(limits, rupees) : per) === "meal") limits.meal = limit;
      else limits.dish = { ...limit, used: false };
      limits.unread = false;
    } else if (role === "user" && mentionsLimit(text)) {
      limits.unread = true;
    }
    const done = parts.flatMap((part) =>
      part.type === "data-step" && part.data.status === "done" ? [part.data.tool] : [],
    );
    if (done.includes("place_order")) limits = none();
    else if (limits.dish && done.includes("add_to_cart")) limits.dish.used = true;
  }
  return limits;
}

/**
 * Holds the model's edit to the limits in the user's own words, which the model may have left out or
 * made up. Its own idea of a limit counts only where code cannot read what they said.
 */
export function withinLimits(
  { max_total: guess, ...edit }: CartEdit,
  { meal, dish, unread }: StatedLimits,
  budget: Cart["budget"] | undefined,
): CartEdit {
  const accepted = budget?.over_budget_accepted ?? false;
  // Once they agreed to go over, only a limit they state afresh counts.
  const stated = meal && (meal.fresh || !accepted) ? meal.rupees : undefined;
  const ownGuess = meal || dish || accepted ? undefined : guess;
  // The ticket already holds the last limit that was used, which may be newer than the one stated.
  const afterUnread = guess ?? (budget?.source === "request" ? undefined : stated);
  const heldToDish = dish && (dish.fresh || !dish.used || edit.replace_dish_id !== undefined);
  return {
    ...edit,
    max_total: unread ? afterUnread : (stated ?? ownGuess),
    max_price: heldToDish ? dish.rupees : undefined,
  };
}
