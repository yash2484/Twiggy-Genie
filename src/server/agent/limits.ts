import type { ToolInput } from "@/contract/tools";
import { statedLimit } from "./stated-limit";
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
}

export function readLimits(history: OpenTurn["history"]): StatedLimits {
  const limits: StatedLimits = { meal: null, dish: null };
  let used = false;
  for (const [age, { role, text, parts }] of [...history].reverse().entries()) {
    const done = parts.flatMap((part) =>
      part.type === "data-step" && part.data.status === "done" ? [part.data.tool] : [],
    );
    if (done.includes("place_order")) break;
    used ||= done.includes("add_to_cart");
    const stated = role === "user" ? statedLimit(text) : null;
    if (!stated) continue;
    const { rupees, per } = stated;
    if (per === "meal") limits.meal ??= { rupees, fresh: age === 0 };
    else limits.dish ??= { rupees, fresh: age === 0, used };
  }
  return limits;
}

/** Edits the user agreed to go over their limit with, and the ticket they agreed about. */
export interface Lifted {
  edits: CartEdit[];
  version: number;
}

/**
 * Holds the model's edit to the limits in the user's own words, which the model may have left out or
 * made up. Its own idea of a limit counts only when the user's words hold none that code can read.
 */
export function withinLimits(
  { max_total: guess, ...edit }: CartEdit,
  { meal, dish }: StatedLimits,
  accepted: boolean,
  lifted: Lifted | null,
): CartEdit {
  const agreed = lifted?.edits.find(({ dish_id }) => dish_id === edit.dish_id);
  // What a plain yes would have run. A dish limit in "yes, and a dessert under 150" is for the other one.
  if (agreed && !meal?.fresh) {
    const { max_total, max_price, replace_cart } = agreed;
    return { ...edit, max_total, max_price, replace_cart, allow_over_budget: true };
  }
  const ownGuess = meal || dish || accepted || lifted ? undefined : guess;
  // Once they agreed to go over, only a limit they state afresh counts.
  const repeated = meal && (meal.fresh || !accepted) ? meal.rupees : undefined;
  const heldToDish = dish && (dish.fresh || !dish.used || edit.replace_dish_id !== undefined);
  return {
    ...edit,
    max_total: repeated ?? ownGuess,
    max_price: heldToDish ? dish.rupees : undefined,
    // They agreed to go over the old limit, not over one they have only just stated.
    allow_over_budget: lifted !== null && !meal?.fresh && !dish?.fresh,
  };
}
