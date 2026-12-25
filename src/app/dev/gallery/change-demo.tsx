"use client";

import { useState } from "react";
import { useCartChange } from "@/client/use-cart-change";
import { summary } from "@/components/shell/ticket-dock";
import { TicketSheet } from "@/components/shell/ticket-sheet";
import { Ticket, type TicketState } from "@/components/ticket/ticket";
import { Button } from "@/components/ui/button";
import type { Cart, CartItem } from "@/contract/tools";
import { cart } from "./fixtures";

const noop = () => {};

const dish = (dish_id: string, name: string, unit_price: number): CartItem => ({
  dish_id,
  name,
  quantity: 1,
  unit_price,
  line_total: unit_price,
  veg_type: "veg",
  spice_level: 0,
  allergens: [],
});

const RASMALAI = dish("D0003", "Rasmalai (Large)", 124);
const JAMUN = dish("D0004", "Gulab Jamun with a very long name that will not fit", 187);
const ELSEWHERE = [dish("D0100", "Idli (Regular)", 90), dish("D0101", "Filter Coffee", 60)];

/** One more of a dish for one person, or one less. A dish at none leaves the ticket. */
function portion(items: readonly CartItem[], line: CartItem, more: number): CartItem[] {
  const same = (other: CartItem) => other.dish_id === line.dish_id && other.for === line.for;
  const had = items.find(same);
  const quantity = (had?.quantity ?? 0) + more;
  const next = { ...line, quantity, line_total: line.unit_price * quantity };
  const all = had ? items.map((other) => (same(other) ? next : other)) : [...items, next];
  return all.filter((other) => other.quantity > 0);
}

const holding = (items: CartItem[]): Cart => ({
  ...cart,
  items,
  total: items.reduce((sum, item) => sum + item.line_total, 0),
});

/** A ticket that can be changed by hand, to see a change print. Narrow the window for the strip. */
export function ChangeDemo() {
  const [now, setNow] = useState(() => holding([]));
  const changes = useCartChange(now);
  const state: TicketState =
    now.items.length > 0 ? { kind: "draft", cart: now, voided: null } : { kind: "empty" };
  const set = (items: CartItem[]) => setNow(holding(items));
  const step = (line: CartItem, more: number) => set(portion(now.items, line, more));
  const setQuantity = (dishId: string, quantity: number) => {
    const mine = now.items.find((item) => item.dish_id === dishId && !item.for);
    if (mine) step(mine, quantity - mine.quantity);
  };
  const ticket = (
    <Ticket
      state={state}
      busy={false}
      change={changes.showing}
      problem={null}
      onQuantity={setQuantity}
      onReview={noop}
      onPlace={noop}
      onEdit={noop}
      onCancelOrder={noop}
      onNewOrder={noop}
      onBackToCart={noop}
    />
  );
  const actions: [string, () => void][] = [
    ["Add Rasmalai", () => step(RASMALAI, 1)],
    ["Add a long name", () => step(JAMUN, 1)],
    ["A friend adds", () => step({ ...RASMALAI, for: "Asha" }, 1)],
    ["Another restaurant", () => set(ELSEWHERE)],
    ["Empty it", () => set([])],
  ];
  return (
    <section aria-label="A change to the ticket" className="mx-auto max-w-sm px-5 pt-8 pb-24">
      <div className="mb-4 flex flex-wrap gap-2">
        {actions.map(([label, act]) => (
          <Button key={label} size="sm" variant="secondary" onClick={act}>
            {label}
          </Button>
        ))}
      </div>
      {ticket}
      <div className="fixed inset-x-0 bottom-0 z-20">
        <TicketSheet strip={summary(state, null, false, changes)} onOpen={changes.settle}>
          {ticket}
        </TicketSheet>
      </div>
    </section>
  );
}
