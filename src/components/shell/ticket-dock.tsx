"use client";

import { ChevronUp, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useTicket } from "@/client/ticket-provider";
import { price } from "../food/format";
import { Ticket, type TicketState } from "../ticket/ticket";
import { cn } from "../ui/cn";

function LiveTicket() {
  const { state, busy, problem, actions } = useTicket();
  return <Ticket state={state} busy={busy} problem={problem} {...actions} />;
}

/** Desktop: the ticket is always on the right. */
export function TicketColumn() {
  return (
    <aside
      aria-label="Ticket"
      className="sticky top-16 hidden max-h-[calc(100dvh-4rem)] w-[23rem] shrink-0 self-start overflow-y-auto px-5 pt-6 pb-10 lg:block"
    >
      <LiveTicket />
    </aside>
  );
}

function summary(state: TicketState): { label: string; amount: string; pink: boolean } | null {
  switch (state.kind) {
    case "empty":
      return null;
    case "draft": {
      const count = state.cart.items.reduce((sum, item) => sum + item.quantity, 0);
      return {
        label: `${count} ${count === 1 ? "item" : "items"}, not ordered yet`,
        amount: price(state.cart.total),
        pink: false,
      };
    }
    case "quoted":
      return { label: "Ready for your yes", amount: price(state.quote.total), pink: false };
    case "second_copy":
      return { label: "One more yes needed", amount: price(state.quote.total), pink: true };
    case "placed":
      return {
        label: state.order.status.toLowerCase().replaceAll("_", " "),
        amount: price(state.order.total),
        pink: false,
      };
  }
}

/** Phones: a torn strip of the ticket above the tabs, which opens the whole thing. */
export function TicketStrip() {
  const { state, reveals } = useTicket();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = summary(state);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page should not open under the sheet
  useEffect(() => dialog.current?.close(), [pathname]);

  useEffect(() => {
    // On a wide screen the ticket is already in view, and a modal inside a hidden parent traps focus.
    const sheet = dialog.current;
    if (reveals > 0 && sheet?.parentElement?.offsetParent && !sheet.open) sheet.showModal();
  }, [reveals]);

  return (
    <div className="lg:hidden">
      {strip && (
        <button
          type="button"
          onClick={() => dialog.current?.showModal()}
          className={cn(
            "flex min-h-13 w-full items-center justify-between gap-3 border-t px-4 text-left text-carbon",
            strip.pink ? "border-pink-edge bg-pink" : "border-canary-edge bg-canary",
          )}
        >
          <span className="font-semibold first-letter:uppercase">{strip.label}</span>
          <span className="numeric flex items-center gap-1.5 font-bold text-lg">
            {strip.amount}
            <ChevronUp aria-hidden size={18} />
            <span className="sr-only">Open ticket</span>
          </span>
        </button>
      )}
      <dialog
        ref={dialog}
        aria-label="Your ticket"
        className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-panel bg-ground px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-sheet backdrop:bg-leaf-950/55 sm:mx-auto sm:max-w-md"
      >
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="grid size-11 place-items-center rounded-control text-ink-soft hover:bg-leaf-100"
          >
            <X aria-hidden size={20} />
            <span className="sr-only">Close ticket</span>
          </button>
        </div>
        <LiveTicket />
      </dialog>
    </div>
  );
}
