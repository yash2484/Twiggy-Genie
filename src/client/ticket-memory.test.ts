import { describe, expect, it } from "vitest";
import { type Order, QUOTE_LIFETIME_MS, type Quote } from "@/contract/tools";
import {
  emptyMemory,
  overLimitToOffer,
  problemToShow,
  quoteInFront,
  remember,
  type TicketEvent,
  type TicketMemory,
} from "./ticket-memory";

const QUOTED_AT = Date.parse("2026-12-23T12:00:00.000Z");
const quote = (id: string, quotedAt = QUOTED_AT) =>
  ({
    confirmation_id: id,
    total: 272,
    expires_at: new Date(quotedAt + QUOTE_LIFETIME_MS).toISOString(),
  }) as Quote;
const order = (id: string, placedAt: number) =>
  ({ order_id: id, placed_at: new Date(placedAt).toISOString() }) as Order;
const given = (memory: TicketMemory, ...events: TicketEvent[]) => events.reduce(remember, memory);

const quoted = given(emptyMemory(null), { type: "quoted", quote: quote("yes-1"), at: QUOTED_AT });
const unsure = given(quoted, { type: "lost_answer" });

/** One of every event that says nothing about whether the yes became an order. */
const UNRELATED: { [Type in TicketEvent["type"]]?: Extract<TicketEvent, { type: Type }>[] } = {
  cart_edited: [
    { type: "cart_edited", cartIsEmpty: false },
    { type: "cart_edited", cartIsEmpty: true },
  ],
  cart_moved: [{ type: "cart_moved", cartIsEmpty: false }],
  lapsed: [{ type: "lapsed" }],
  ordered: [{ type: "ordered", order: order("older", QUOTED_AT - 60_000) }],
  refused: [{ type: "refused", confirmationId: "another-yes", message: "No." }],
  lost_answer: [{ type: "lost_answer" }],
  asked_again: [{ type: "asked_again", cartReadAt: QUOTED_AT + 5_000 }],
  failed: [{ type: "failed", message: "We could not reach Twiggy. Check your connection." }],
  trying: [{ type: "trying" }],
  edit_opened: [{ type: "edit_opened" }],
  cart_opened: [{ type: "cart_opened" }],
  order_put_away: [{ type: "order_put_away" }],
};
const unrelated = Object.values(UNRELATED).flat();

describe("a yes whose answer got lost", () => {
  it("stays in doubt through any two events that do not settle it", () => {
    for (const first of unrelated) {
      for (const second of unrelated) {
        const memory = given(unsure, first, second);
        const name = `${first.type}, then ${second.type}`;
        expect(problemToShow(memory), name).toContain(
          "cannot tell whether your order went through",
        );
        expect(quoteInFront(memory)?.confirmation_id, name).toBe("yes-1");
        expect(memory.voided, name).toBeNull();
      }
    }
  });

  it("shows a failed edit next to the doubt, not instead of it", () => {
    const memory = given(unsure, { type: "failed", message: "That dish is sold out." });
    expect(problemToShow(memory)).toMatch(/cannot tell .* That dish is sold out\.$/);
  });

  it.each<[string, TicketEvent]>([
    ["the order", { type: "ordered", order: order("new", QUOTED_AT + 3_000) }],
    ["a refusal of the same yes", { type: "refused", confirmationId: "yes-1", message: "No." }],
    ["a new quote", { type: "quoted", quote: quote("yes-2"), at: QUOTED_AT + 9_000 }],
  ])("is settled by %s", (_name, event) => {
    const memory = given(unsure, { type: "edit_opened" }, event);
    expect(memory.doubt).toBeNull();
    expect(problemToShow(memory) ?? "").not.toContain("cannot tell");
    expect(quoteInFront(memory)?.confirmation_id).not.toBe("yes-1");
  });

  it("is settled by any order when Genie sent the yes and the quote was never here", () => {
    const memory = given(emptyMemory(null), { type: "lost_answer" });
    expect(problemToShow(memory)).toContain("cannot tell");
    expect(given(memory, { type: "ordered", order: order("new", QUOTED_AT) }).doubt).toBeNull();
  });

  it("does not take the user away from the cart or an older order when the yes is repeated", () => {
    const editing = given(unsure, { type: "edit_opened" }, { type: "lost_answer" });
    expect(editing.editing).toBe(true);
    const reading = given(
      unsure,
      { type: "ordered", order: order("older", QUOTED_AT - 60_000) },
      { type: "lost_answer" },
    );
    expect(reading.orderInFront).toBe(true);
  });
});

describe("a quantity over the limit", () => {
  const more = { dishId: "D0001", quantity: 7 };
  const refused: TicketEvent = { type: "failed", message: "₹363 over the limit.", overLimit: more };

  it("can be allowed from the ticket", () => {
    const memory = given(emptyMemory(null), refused);
    expect(problemToShow(memory)).toBe("₹363 over the limit.");
    expect(overLimitToOffer(memory)).toEqual(more);
  });

  it.each<[string, TicketEvent]>([
    ["trying again", { type: "trying" }],
    ["another change to the cart", { type: "cart_edited", cartIsEmpty: false }],
    ["a change made elsewhere", { type: "cart_moved", cartIsEmpty: false }],
    ["another refusal", { type: "failed", message: "That dish is sold out." }],
    ["a new quote", { type: "quoted", quote: quote("yes-2"), at: QUOTED_AT }],
  ])("is no longer offered after %s", (_name, event) => {
    expect(overLimitToOffer(given(emptyMemory(null), refused, event))).toBeNull();
  });

  it("is not offered while an order is in doubt", () => {
    expect(overLimitToOffer(given(unsure, refused))).toBeNull();
  });
});

describe("a quote that nobody said yes to", () => {
  it("is void once the cart changes", () => {
    const memory = given(quoted, { type: "cart_edited", cartIsEmpty: false });
    expect(memory).toMatchObject({ quote: null, voided: { total: 272 }, problem: null });
  });

  it("lapses with a word about it", () => {
    expect(problemToShow(given(quoted, { type: "lapsed" }))).toContain("lapsed");
  });

  it("outlives the refusal of an earlier yes", () => {
    const refusal: TicketEvent = { type: "refused", confirmationId: "yes-0", message: "No." };
    expect(given(quoted, refusal).quote?.confirmation_id).toBe("yes-1");
  });
});
