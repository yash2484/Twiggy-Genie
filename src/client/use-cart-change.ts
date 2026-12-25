"use client";

import { useCallback, useEffect, useState } from "react";
import type { Cart } from "@/contract/tools";
import { type CartChange, cartChange, joined } from "./cart-change";

/** A little over the ticket's longest animation. */
const SHOWING_MS = 700;
/** How long the phone strip says what was added. */
const SAYING_MS = 1_800;

export interface CartChanges {
  /** What the ticket is showing move. Null once it has, so nothing drawn later replays it. */
  showing: CartChange | null;
  /** The dishes there are more of, for the phone strip to name. */
  added: readonly string[] | null;
  /** For when a copy of the ticket comes into view, which should find it at rest. */
  settle: () => void;
}

/** Watches the cart for changes made after it first loaded. Needs the same object until it changes. */
export function useCartChange(cart: Cart | undefined): CartChanges {
  const [seen, setSeen] = useState(cart);
  const [showing, setShowing] = useState<CartChange | null>(null);
  const [added, setAdded] = useState<readonly string[] | null>(null);

  // Compared while rendering, so a new row is never painted whole before it prints.
  if (cart && cart !== seen) {
    setSeen(cart);
    const change = seen ? cartChange(seen, cart) : null;
    if (change) {
      setShowing(joined(showing, change));
      setAdded(change.more.length > 0 ? change.more : null);
    } else if (cart.items.length === 0) {
      setShowing(null);
      setAdded(null);
    }
  }

  useForget(showing, setShowing, SHOWING_MS);
  useForget(added, setAdded, SAYING_MS);
  const settle = useCallback(() => setShowing(null), []);

  return { showing, added, settle };
}

/** Puts a value away a set time after it last changed. */
function useForget<T>(value: T | null, set: (none: null) => void, ms: number) {
  useEffect(() => {
    if (value === null) return;
    const timer = setTimeout(() => set(null), ms);
    return () => clearTimeout(timer);
  }, [value, set, ms]);
}
