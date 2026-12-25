import type { CartItem } from "./tools";

/** One real search for this visitor, from their question to a slip nobody has said yes to. */
export interface WorkedExample {
  question: string;
  /** What the search left out and why, then what it found. */
  checks: string[];
  restaurant: string;
  minutes: number;
  item: Omit<CartItem, "spice_level">;
  warnings: string[];
}
