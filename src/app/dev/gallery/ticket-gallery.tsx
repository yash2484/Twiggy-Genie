"use client";

import { Ticket, type TicketState } from "@/components/ticket/ticket";
import { cart, order, quote } from "./fixtures";

const noop = () => {};

const STATES: [string, TicketState, string | null][] = [
  ["Empty", { kind: "empty" }, null],
  ["Editing", { kind: "draft", cart, voided: null }, null],
  [
    "Edited after a quote",
    {
      kind: "draft",
      cart: { ...cart, total: 1258, budget: { ...cart.budget, over_by: 258 } },
      voided: { total: 915 },
    },
    "Peanut Chikki has peanut listed, which is on your allergy list. Your cart is unchanged.",
  ],
  ["Quoted", { kind: "quoted", quote: quote(5, 1) }, null],
  ["Second copy", { kind: "second_copy", quote: quote(6, 2), limit: null }, null],
  ["Placed", { kind: "placed", order: order("PREPARING"), cartWaiting: true }, null],
  ["Just placed", { kind: "placed", order: order("PLACED"), cartWaiting: false }, null],
  ["Cancelled", { kind: "placed", order: order("CANCELLED"), cartWaiting: false }, null],
];

export function TicketGallery() {
  return (
    <main className="grid items-start gap-8 p-8 sm:grid-cols-2 xl:grid-cols-4">
      {STATES.map(([label, state, problem]) => (
        <div key={label}>
          <p className="mb-4 text-ink-soft text-sm">{label}</p>
          <Ticket
            state={state}
            busy={false}
            problem={problem}
            onQuantity={noop}
            onReview={noop}
            onPlace={noop}
            onEdit={noop}
            onCancelOrder={noop}
            onNewOrder={noop}
            onBackToCart={noop}
          />
        </div>
      ))}
    </main>
  );
}
