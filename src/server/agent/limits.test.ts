import { describe, expect, it } from "vitest";
import { type Lifted, type StatedLimits, withinLimits } from "./limits";

const NONE: StatedLimits = { meal: null, dish: null };
const meal = (rupees: number, fresh = false): StatedLimits => ({
  ...NONE,
  meal: { rupees, fresh },
});
const dish = (rupees: number, more: { fresh?: boolean; used?: boolean } = {}): StatedLimits => ({
  ...NONE,
  dish: { rupees, fresh: false, used: false, ...more },
});

const held = (
  edit: Partial<Parameters<typeof withinLimits>[0]>,
  limits: StatedLimits,
  accepted = false,
  lifted: Lifted | null = null,
) => {
  const {
    max_total = null,
    max_price = null,
    allow_over_budget = false,
  } = withinLimits({ dish_id: "D0001", ...edit }, limits, accepted, lifted);
  return [max_total, max_price, allow_over_budget];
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
    expect(held(edit, limits)).toEqual([total, price, false]);
  });

  it.each([
    ["the model's own", NONE, null],
    ["one they agreed to pass", meal(500), null],
    ["one they state afresh", meal(500, true), 500],
  ])("after a yes to going over, for %s", (_, limits, total) => {
    expect(held({ max_total: 300 }, limits, true)).toEqual([total, null, false]);
  });
});

describe("a yes that asks for more", () => {
  const lifted: Lifted = { edits: [{ dish_id: "D0001", max_total: 400 }], version: 3 };

  it.each([
    ["a dish they agreed to", "D0001", meal(500), [400, null, true]],
    ["another dish", "D0002", NONE, [null, null, true]],
    // "Yes, and a dessert under 150"
    [
      "a dish they agreed to, beside a new limit",
      "D0001",
      dish(150, { fresh: true }),
      [400, null, true],
    ],
    ["another dish under a new limit", "D0002", dish(150, { fresh: true }), [null, 150, false]],
    // "Yes, but keep it under 900"
    ["a dish they agreed to, under a new total", "D0001", meal(900, true), [900, null, false]],
  ])("covers %s", (_, dish_id, limits, carried) => {
    expect(held({ dish_id }, limits, false, lifted)).toEqual(carried);
  });
});
