import type { Cart, CartItem } from "@/contract/tools";

type Line = Pick<CartItem, "dish_id" | "name" | "quantity" | "for">;
type Snapshot = Pick<Cart, "total"> & { items: readonly Line[] };

/** What a change of the cart did to the ticket. */
export interface CartChange {
  /** Rows that were not on the ticket before. */
  added: ReadonlySet<string>;
  /** Rows that have another number of portions. */
  changed: ReadonlySet<string>;
  /** Names of the dishes there are more of, new ones and repeats. */
  more: readonly string[];
  /** The total before, for the new one to count from. */
  from: number;
}

/** One row of the ticket. Two people can have the same dish, so a row is a dish and whose it is. */
export const rowKey = (line: Pick<Line, "dish_id" | "for">) =>
  JSON.stringify([line.for ?? "", line.dish_id]);

/** Null when nothing on the ticket moved, or when it was emptied, which leaves nothing to show. */
export function cartChange(before: Snapshot, after: Snapshot): CartChange | null {
  if (after.items.length === 0) return null;
  const were = new Map(before.items.map((line) => [rowKey(line), line.quantity]));
  const still = new Set(after.items.map(rowKey));
  // A friend who renames themselves moves no food, so a row of theirs that went can stand for one
  // that came.
  const gone = before.items.filter((line) => line.for && !still.has(rowKey(line)));
  const added = new Set<string>();
  const changed = new Set<string>();
  const more: string[] = [];
  for (const line of after.items) {
    const key = rowKey(line);
    const had = were.get(key);
    if (had === undefined) {
      const old = gone.findIndex(
        (was) => line.for && was.dish_id === line.dish_id && was.quantity === line.quantity,
      );
      if (old >= 0) {
        gone.splice(old, 1);
        continue;
      }
      added.add(key);
    } else if (had !== line.quantity) {
      changed.add(key);
    }
    if (line.quantity > (had ?? 0)) more.push(line.name);
  }
  if (added.size === 0 && changed.size === 0 && before.total === after.total) return null;
  return { added, changed, more, from: before.total };
}

/** A change that comes while the last is still showing joins it, so no row is cut off mid-print. */
export function joined(showing: CartChange | null, next: CartChange): CartChange {
  if (!showing) return next;
  return {
    ...next,
    added: new Set([...showing.added, ...next.added]),
    changed: new Set([...showing.changed, ...next.changed]),
  };
}

/** For the phone strip, in two parts so that a long dish name is the only thing ever cut. */
export function addedWords(more: readonly string[]): { dish: string; rest: string } {
  const [dish = "", ...others] = more;
  return { dish, rest: others.length > 0 ? ` and ${others.length} more added` : " added" };
}
