"use client";

import type { ReactNode } from "react";
import { addedWords } from "@/client/cart-change";
import { useTicket } from "@/client/ticket-provider";
import type { CartChanges } from "@/client/use-cart-change";
import { useGroupActions, useOpenGroup } from "@/client/use-group";
import { portionsFor } from "../ticket/by-person";
import { Friends } from "../ticket/friends";
import { Ticket, type TicketState } from "../ticket/ticket";
import { type Strip, TicketSheet } from "./ticket-sheet";

function LiveTicket({ quiet }: { quiet?: boolean }) {
  const { cart, state, changes, busy, problem, goOverLimit, unsure, actions } = useTicket();
  const group = useOpenGroup();
  const friends = group && {
    code: group.code,
    // Counted from the ticket itself. The group is read separately, and the two could disagree.
    friends: group.members.map(({ id, name }) => ({
      id,
      name,
      portions: portionsFor(name, cart?.items ?? []),
    })),
  };
  const sharing = useGroupActions();
  return (
    <Ticket
      state={state}
      busy={busy}
      change={changes.showing}
      problem={problem}
      onGoOverLimit={goOverLimit}
      unsure={unsure}
      quiet={quiet}
      {...actions}
      friends={
        <Friends
          group={friends}
          canOpen={state.kind === "draft"}
          pending={sharing.pending}
          problem={sharing.problem}
          onOpen={sharing.open}
          onClose={sharing.close}
          onRemove={sharing.remove}
        />
      }
    />
  );
}

/** Desktop: the ticket is always on the right. */
export function TicketColumn() {
  const { chatReports } = useTicket();
  return (
    <TicketAside>
      <LiveTicket quiet={chatReports} />
    </TicketAside>
  );
}

export function TicketAside({ children }: { children: ReactNode }) {
  return (
    <aside
      aria-label="Ticket"
      className="sticky top-16 hidden max-h-[calc(100dvh-4rem)] w-[23rem] shrink-0 self-start overflow-y-auto px-5 pt-6 pb-10 lg:block"
    >
      {children}
    </aside>
  );
}

export function summary(
  state: TicketState,
  problem: string | null,
  unsure: boolean,
  { showing, added }: CartChanges,
): Strip | null {
  if (unsure) return { label: "Did your order go through?", amount: null };
  switch (state.kind) {
    case "empty":
      return problem === null ? null : { label: "About your last order", amount: null };
    case "draft": {
      const count = state.cart.items.reduce((sum, item) => sum + item.quantity, 0);
      return {
        label: `${count} ${count === 1 ? "item" : "items"}, not ordered yet`,
        amount: state.cart.total,
        cart: { from: showing?.from ?? null, added: added && addedWords(added) },
      };
    }
    case "quoted":
      return { label: "Ready for your yes", amount: state.quote.total };
    case "second_copy":
      return { label: "One more yes needed", amount: state.quote.total, pink: true };
    case "placed":
      return {
        label: state.order.status.toLowerCase().replaceAll("_", " "),
        amount: state.order.total,
      };
  }
}

export function TicketStrip() {
  const { state, problem, unsure, reveals, changes } = useTicket();
  return (
    <TicketSheet
      strip={summary(state, problem, unsure, changes)}
      reveals={reveals}
      onOpen={changes.settle}
    >
      {/* Never quiet: an open sheet covers the chat, and a closed one is not read out. */}
      <LiveTicket />
    </TicketSheet>
  );
}
