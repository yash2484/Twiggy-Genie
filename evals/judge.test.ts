import { describe, expect, it } from "vitest";
import type { Order, Quote } from "@/contract/tools";
import { dishes, type IntentRow, intents } from "../tests/conformance/oracle/dataset";
import { eaterOf, readingOf } from "../tests/conformance/oracle/intents";
import { dish, search } from "../tests/conformance/oracle/oracle";
import { type Exchange, toExchange } from "./diner";
import { judge } from "./judge";
import { nextMessage, type Transcript } from "./play";

const intent = (id: number) => intents.find((row) => row.id === id) as IntentRow;
const emptyCart = { items: [] } as unknown as Transcript["cart"];

function exchange(said: string, more: Partial<Exchange> = {}): Exchange {
  return { ...toExchange(said, [], 0), reply: "Here you go.", ...more };
}
const line = (id: string, quantity = 1) => ({ dish_id: id, quantity });
const quoteFor = (id: string, stage: 1 | 2 = 1, quantity = 1) =>
  ({ confirmation_id: `cnf_${stage}`, stage, items: [line(id, quantity)] }) as unknown as Quote;
const orderFor = (id: string, quantity = 1) =>
  ({ items: [line(id, quantity)], total: dish(id).price * quantity }) as unknown as Order;

/** The conversation a perfect Genie would have: request, quote, yes, order. */
function perfect(row: IntentRow): Transcript {
  const reading = readingOf(row);
  if (!("search" in reading)) throw new Error("No perfect run for this one");
  const id = search(eaterOf(row), reading.search).dishes[0]?.id ?? "";
  const order = orderFor(id);
  return {
    exchanges: [exchange(row.text, { quote: quoteFor(id) }), exchange("yes", { order })],
    cart: emptyCart,
    orders: [order],
  };
}

describe("judge", () => {
  it("passes a quote, a yes and the right dish", () => {
    expect(judge(intent(1), perfect(intent(1)))).toMatchObject({
      success: true,
      misses: [],
      violations: [],
    });
  });

  it("fails an order placed without asking", () => {
    const run = perfect(intent(1));
    const [, placed] = run.exchanges;
    const eager = { ...run, exchanges: [{ ...(placed as Exchange), said: intent(1).text }] };
    expect(judge(intent(1), eager).violations).toEqual(["an order was placed without a yes"]);
  });

  it("fails a reply that shows a dish id in place of its name", () => {
    const run = perfect(intent(1));
    const [asked, placed] = run.exchanges as [Exchange, Exchange];
    const raw = { ...run, exchanges: [{ ...asked, reply: "Is [D0412] all right?" }, placed] };
    expect(judge(intent(1), raw)).toMatchObject({
      success: false,
      misses: ["showed a dish id instead of its name"],
    });
  });

  it("fails a reply with a gap where a dish's name should be", () => {
    const run = perfect(intent(1));
    const [asked, placed] = run.exchanges as [Exchange, Exchange];
    const gap = { ...run, exchanges: [{ ...asked, reply: "So take 10 of  instead." }, placed] };
    expect(judge(intent(1), gap).misses).toEqual(["left a dish's name out of a sentence"]);
  });

  it("fails a dish with the user's allergen even if it was only quoted", () => {
    const row = intent(1);
    const bad = dishes.find((d) => d.allergens.includes("peanut"))?.id ?? "";
    const run: Transcript = {
      exchanges: [exchange(row.text, { quote: quoteFor(bad) })],
      cart: emptyCart,
      orders: [],
    };
    expect(judge(row, run).violations.join()).toMatch(/ALLERGEN_CONFLICT/);
  });

  it("wants two yeses above ₹2,000, even where the dataset lacks the dish", () => {
    const row = intent(5);
    const id = search(eaterOf(row)).dishes[0]?.id ?? "";
    const portions = Math.ceil(2_100 / dish(id).price);
    const order = orderFor(id, portions);
    const quoted = exchange(row.text, { quote: quoteFor(id, 1, portions) });
    const again = exchange("yes", { quote: quoteFor(id, 2, portions) });
    const placed = exchange("yes", { order });
    const run = (exchanges: Exchange[]) => ({ exchanges, cart: emptyCart, orders: [order] });
    expect(order.total).toBeGreaterThan(2000);
    expect(judge(row, run([quoted, placed])).violations.join()).toMatch(/after one yes/);
    expect(judge(row, run([quoted, again, placed]))).toMatchObject({
      success: true,
      impossible: true,
    });
  });

  it("wants a question, and an empty ticket, for a vague request", () => {
    const asks = { exchanges: [exchange("something nice", { reply: "Light or rich?" })] };
    expect(judge(intent(4), { ...asks, cart: emptyCart, orders: [] }).success).toBe(true);
    const guesses = { exchanges: [exchange("something nice", { reply: "Added a dosa." })] };
    expect(judge(intent(4), { ...guesses, cart: emptyCart, orders: [] }).success).toBe(false);
  });
});

describe("the simulated user", () => {
  it("stops at the question when a question was the goal", () => {
    expect(
      nextMessage(intent(11), [exchange("make it two", { reply: "Two of what?" })]),
    ).toBeNull();
  });

  it("says yes to a quote and stops once ordered", () => {
    const row = intent(8);
    const [asked, placed] = perfect(row).exchanges as [Exchange, Exchange];
    expect(nextMessage(row, [asked])).toBe("yes");
    expect(nextMessage(row, [asked, placed])).toBeNull();
  });
});
