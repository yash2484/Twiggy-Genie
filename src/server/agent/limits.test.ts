import { describe, expect, it } from "vitest";
import type { Cart } from "@/contract/tools";
import { readLimits, type StatedLimits, withinLimits } from "./limits";
import type { OpenTurn } from "./store";

const NONE: StatedLimits = { meal: null, dish: null, unread: false };
const meal = (rupees: number, fresh = false): StatedLimits => ({
  ...NONE,
  meal: { rupees, fresh },
});
const dish = (rupees: number, more: { fresh?: boolean; used?: boolean } = {}): StatedLimits => ({
  ...NONE,
  dish: { rupees, fresh: false, used: false, ...more },
});

const budget = (source: Cart["budget"]["source"], accepted = false) =>
  ({ limit: 400, source, over_budget_accepted: accepted }) as Cart["budget"];

const held = (
  edit: Partial<Parameters<typeof withinLimits>[0]>,
  limits: StatedLimits,
  on = budget(null),
) => {
  const { max_total = null, max_price = null } = withinLimits(
    { dish_id: "D0001", ...edit },
    limits,
    on,
  );
  return [max_total, max_price];
};

describe("the limits an edit carries", () => {
  it.each([
    ["the model's own, when the user's words hold none", { max_total: 300 }, NONE, [300, null]],
    ["the user's, not the model's", { max_total: 300 }, meal(500), [500, null]],
    ["the dish's, without the model's", { max_total: 150 }, dish(150), [null, 150]],
    ["none, once a dish went on", { max_total: 150 }, dish(150, { used: true }), [null, null]],
    [
      "the dish's again, in a swap",
      { replace_dish_id: "D2" },
      dish(150, { used: true }),
      [null, 150],
    ],
    ["both, when both were stated", {}, { ...meal(500), dish: dish(150).dish }, [500, 150]],
  ])("are %s", (_, edit, limits, [total, price]) => {
    expect(held(edit, limits)).toEqual([total, price]);
  });

  it.each([
    ["the model's own", NONE, null],
    ["one they agreed to pass", meal(500), null],
    ["one they state afresh", meal(500, true), 500],
  ])("after a yes to going over, for %s", (_, limits, total) => {
    expect(held({ max_total: 300 }, limits, budget("request", true))).toEqual([total, null]);
  });
});

describe("words about a limit that code cannot read", () => {
  const unread = { ...meal(400), unread: true };

  it.each([
    ["take the model's reading", { max_total: 500 }, budget("request"), 500],
    ["leave the limit on the ticket as it is", {}, budget("request"), null],
    ["fall back to the one stated before", {}, budget("profile"), 400],
  ])("%s", (_, edit, on, total) => expect(held(edit, unread, on)).toEqual([total, null]));
});

describe("the limits a chat has stated", () => {
  const start = Date.parse("2026-12-24T10:00:00Z");
  /** One message a minute. A list holds the tools of a reply. */
  const chat = (...messages: (string | string[])[]) =>
    messages.map((message, i) => ({
      role: typeof message === "string" ? "user" : "assistant",
      text: typeof message === "string" ? message : "",
      parts:
        typeof message === "string"
          ? []
          : message.map((tool) => ({ type: "data-step", data: { tool, status: "done" } })),
      at: new Date(start + i * 60_000),
    })) as OpenTurn["history"];
  const minute = (minutes: number) => new Date(start + minutes * 60_000);
  const added = ["add_to_cart"];

  it.each<[string, (string | string[])[], number | null, number | null]>([
    ["keep the newest", ["dinner under 400", added, "dinner under 500"], 500, null],
    ["change the one there is", ["dinner under 400", added, "make it 500"], 500, null],
    ["change a dish's", ["a dessert under 150", [], "make it 200"], null, 200],
    ["change the closest", ["dinner under 400", "a dessert under 150", "make it 200"], 400, 200],
    ["change the closest", ["dinner under 400", "a dessert under 150", "make it 500"], 500, 150],
    ["take a first one for the meal", ["my limit is 300"], 300, null],
    ["take a plain one for the meal", ["a dessert under 150", "my limit is 400"], 400, 150],
    [
      "end with an order in the chat",
      ["dinner under 400", added, "yes", ["place_order"]],
      null,
      null,
    ],
  ])("%s: %j", (_, messages, total, price) => {
    const limits = readLimits(chat(...messages), null);
    expect([limits.meal?.rupees ?? null, limits.dish?.rupees ?? null]).toEqual([total, price]);
  });

  it("end with an order from the ticket", () => {
    const history = chat("dinner under 400", added, "a lassi under 100");
    expect(readLimits(history, minute(1.5))).toMatchObject({ meal: null, dish: { rupees: 100 } });
    expect(readLimits(history, minute(-60))).toMatchObject({ meal: { rupees: 400 } });
  });
});
