import { type Order, QUOTE_LIFETIME_MS, type Quote } from "@/contract/tools";

/** A quantity refused only because of the user's own limit, so the user can allow it. */
export interface OverLimit {
  dishId: string;
  quantity: number;
}

/**
 * What the ticket remembers between answers from the server. The rule that matters most lives here:
 * once a yes may have become an order, only something that settles it may end the doubt. That is the
 * order itself, a refusal of that same yes, or a new quote. Every other event leaves it alone.
 */
export interface TicketMemory {
  quote: Quote | null;
  /** A yes whose answer got lost. The quote is null when Genie sent the yes and we never saw it. */
  doubt: { quote: Quote | null } | null;
  /** Carts read before this say nothing new about the quote. */
  checkedAt: number;
  /** The user went back to the cart. The quote still counts until they change something. */
  editing: boolean;
  voided: { total: number } | null;
  orderId: string | null;
  /** Set by anything that happens to an order, and cleared by anything that happens to the cart. */
  orderInFront: boolean;
  /** The last refusal or failure. It never says anything about the doubt. */
  problem: { message: string; overLimit?: OverLimit } | null;
}

export type TicketEvent =
  | { type: "cart_edited"; cartIsEmpty: boolean }
  /** The cart changed outside this page. */
  | { type: "cart_moved"; cartIsEmpty: boolean }
  | { type: "quoted"; quote: Quote; at: number }
  | { type: "lapsed" }
  | { type: "ordered"; order: Order }
  /** The server refused this yes, so it did not become an order. */
  | { type: "refused"; confirmationId: string; message: string }
  /** No quote means the one in front. */
  | { type: "lost_answer"; quote?: Quote }
  | { type: "asked_again"; cartReadAt: number }
  | { type: "failed"; message: string; overLimit?: OverLimit }
  | { type: "trying" }
  | { type: "edit_opened" }
  | { type: "cart_opened" }
  | { type: "order_put_away" };

const UNSURE =
  "We lost the connection and cannot tell whether your order went through. Check Orders before trying again.";
const LAPSED = "That quote lapsed after ten minutes. Review the order again for a fresh one.";

export const emptyMemory = (orderId: string | null): TicketMemory => ({
  quote: null,
  doubt: null,
  checkedAt: 0,
  editing: false,
  voided: null,
  orderId,
  orderInFront: false,
  problem: null,
});

/** The quote to show: a yes in doubt goes before anything else. */
export const quoteInFront = (memory: TicketMemory): Quote | null =>
  memory.doubt?.quote ?? memory.quote;

export function problemToShow({ doubt, problem }: TicketMemory): string | null {
  if (!doubt) return problem?.message ?? null;
  return problem ? `${UNSURE} ${problem.message}` : UNSURE;
}

/** The refused quantity the user may still allow. Not while an order is in doubt. */
export const overLimitToOffer = ({ doubt, problem }: TicketMemory): OverLimit | null =>
  doubt ? null : (problem?.overLimit ?? null);

/** The user can open an older order while a yes is in doubt. That one settles nothing. */
function settles(order: Order, quote: Quote | null): boolean {
  if (!quote) return true;
  const quotedAt = Date.parse(quote.expires_at) - QUOTE_LIFETIME_MS;
  return Date.parse(order.placed_at) >= quotedAt;
}

export function remember(memory: TicketMemory, event: TicketEvent): TicketMemory {
  switch (event.type) {
    case "cart_edited":
    case "cart_moved": {
      const { quote } = memory;
      const next = {
        ...memory,
        // Nobody may say that a quote in doubt no longer counts. It is not in `quote`.
        voided: quote && !event.cartIsEmpty ? { total: quote.total } : null,
        quote: null,
        editing: false,
      };
      if (event.type === "cart_edited") return { ...next, orderInFront: false, problem: null };
      // The total in an over-limit refusal belonged to the cart before this change.
      return memory.problem?.overLimit ? { ...next, problem: null } : next;
    }
    case "quoted":
      return {
        ...memory,
        quote: event.quote,
        doubt: null,
        checkedAt: event.at,
        editing: false,
        voided: null,
        orderInFront: false,
        problem: null,
      };
    case "lapsed":
      return memory.quote ? { ...memory, quote: null, problem: { message: LAPSED } } : memory;
    case "ordered":
      return {
        ...memory,
        orderId: event.order.order_id,
        orderInFront: true,
        quote: null,
        doubt: memory.doubt && settles(event.order, memory.doubt.quote) ? null : memory.doubt,
        voided: null,
        problem: null,
      };
    case "refused": {
      const isThisYes = (quote: Quote | null | undefined) =>
        quote?.confirmation_id === event.confirmationId;
      return {
        ...memory,
        quote: isThisYes(memory.quote) ? null : memory.quote,
        doubt: isThisYes(memory.doubt?.quote) ? null : memory.doubt,
        editing: false,
        problem: { message: event.message },
      };
    }
    case "lost_answer":
      return {
        ...memory,
        quote: null,
        doubt: { quote: event.quote ?? quoteInFront(memory) },
        // A repeated yes runs by itself. It should not take away what the user is looking at.
        editing: memory.doubt ? memory.editing : false,
        orderInFront: memory.doubt ? memory.orderInFront : false,
        voided: null,
        problem: null,
      };
    case "asked_again":
      return { ...memory, checkedAt: event.cartReadAt };
    case "failed":
      return { ...memory, problem: { message: event.message, overLimit: event.overLimit } };
    case "trying":
      return { ...memory, problem: null };
    case "edit_opened":
      return { ...memory, editing: true, problem: null };
    case "cart_opened":
      return { ...memory, orderInFront: false };
    case "order_put_away":
      return { ...memory, orderId: null };
  }
}
