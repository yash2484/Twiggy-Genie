import { describe, expect, it } from "vitest";
import type { ToolInput, ToolOutput } from "@/contract/tools";
import { exampleFrom } from "./worked-example";

type Result = ToolOutput<"search_restaurants">;

const NOTHING_LEFT_OUT = { closed: 0, diet: 0, allergen: 0, price: 0, eta: 0, other_filters: 0 };

function found(
  total: number,
  excluded: Partial<Result["excluded"]> = {},
  applied: Partial<Result["applied"]> = {},
): Result {
  const dish = {
    dish_id: "D0007",
    name: "Rasmalai (Large)",
    price: 124,
    veg_type: "veg" as const,
    jain_friendly: true,
    spice_level: 0,
    allergens: ["dairy" as const],
    inferred_allergens: [],
    prep_minutes: 15,
    eta_minutes: 36,
    rating: 4.9,
    orderable: true,
    blocked_reasons: [],
  };
  const restaurant = {
    restaurant_id: "R031",
    name: "Biryani Express 31",
    city: "Bengaluru" as const,
    cuisine: "Desserts",
    rating: 4.7,
    price_band: 1,
    open_hours: "10:00-23:00",
    is_open: true,
    travel_minutes: 21,
    match_count: total,
    dishes: [dish],
  };
  return {
    city: "Bengaluru",
    restaurants: total > 0 ? [restaurant] : [],
    total_restaurants: total > 0 ? 1 : 0,
    total_dishes: total,
    applied: { diet: "nonveg", allergens: [], ...applied },
    excluded: { ...NOTHING_LEFT_OUT, ...excluded },
    warnings: [],
  };
}

const checks = (
  result: Result,
  search: ToolInput<"search_restaurants"> = {},
  budget: number | null = null,
) => exampleFrom("Whatever gets here fastest", search, result, budget)?.checks;

describe("worked example", () => {
  it("puts the best match on the slip, once, at its own price", () => {
    expect(exampleFrom("Whatever gets here fastest", {}, found(41), null)).toMatchObject({
      question: "Whatever gets here fastest",
      restaurant: "Biryani Express 31",
      minutes: 36,
      item: { name: "Rasmalai (Large)", veg_type: "veg", quantity: 1, line_total: 124 },
    });
  });

  it("is no example when nothing fits", () => {
    expect(exampleFrom("Something", {}, found(0, { diet: 9 }), null)).toBeNull();
  });

  it("says the visitor's own rules first and leaves out what removed nothing", () => {
    const result = found(
      41,
      { closed: 50, diet: 92, allergen: 67 },
      { diet: "veg", allergens: ["peanut"] },
    );
    expect(checks(result)).toEqual([
      "Left out 67 dishes that list peanut",
      "Left out 92 more that are not veg",
      "Left out 50 more at closed restaurants",
      "Found 41 that fit",
    ]);
    expect(checks(found(41))).toEqual(["Found 41 dishes that fit"]);
  });

  it("speaks of one dish as one", () => {
    const result = found(
      1,
      { closed: 1, diet: 1, allergen: 1 },
      { diet: "jain", allergens: ["soy"] },
    );
    expect(checks(result)).toEqual([
      "Left out 1 dish that lists soy",
      "Left out 1 more that is not marked Jain friendly",
      "Left out 1 more at a closed restaurant",
      "Found 1 that fits",
    ]);
    expect(checks(found(1))).toEqual(["Found 1 dish that fits"]);
  });

  it.each([
    [["dairy", "tree_nut"], "that list dairy or tree nut"],
    [["dairy", "egg", "soy"], "that list dairy, egg or soy"],
    [["dairy", "egg", "gluten", "soy"], "that list something you avoid"],
    // The catalogue has no fish label. The rule goes by the name, so the line must not say "list".
    [["fish"], "with fish in the name"],
    [["fish", "shellfish"], "that list shellfish or have fish in the name"],
  ] as const)("words %j as the labels allow", (allergens, words) => {
    const result = found(5, { allergen: 12 }, { allergens: [...allergens] });
    expect(checks(result)?.[0]).toBe(`Left out 12 dishes ${words}`);
  });

  it("says non-veg for someone who eats egg", () => {
    expect(checks(found(5, { diet: 12 }, { diet: "eggetarian" }))?.[0]).toBe(
      "Left out 12 dishes that are non-veg",
    );
  });

  it("names the limits that were searched with", () => {
    const search = { max_price: 250, max_eta_minutes: 30 };
    expect(checks(found(5, { price: 20, eta: 8 }), search)).toEqual([
      "Left out 20 dishes over ₹250",
      "Left out 8 more over 30 minutes away",
      "Found 5 that fit",
    ]);
    expect(checks(found(5, { price: 20 }), { max_price: 100 }, 100)?.[0]).toBe(
      "Left out 20 dishes over your ₹100 limit",
    );
    expect(checks(found(5, { other_filters: 3 }), { max_spice: 1, min_rating: 4 })?.[0]).toBe(
      "Left out 3 dishes too spicy or at restaurants rated under 4",
    );
    expect(checks(found(5, { other_filters: 1 }), { min_spice: 3 })?.[0]).toBe(
      "Left out 1 dish not spicy enough",
    );
  });

  it("never needs more than four lines, and still accounts for every dish", () => {
    const result = found(
      41,
      { closed: 50, diet: 92, allergen: 67, price: 20, eta: 8 },
      { diet: "veg", allergens: ["peanut"] },
    );
    expect(checks(result, { max_price: 250, max_eta_minutes: 30 })).toEqual([
      "Left out 67 dishes that list peanut",
      "Left out 92 more that are not veg",
      "Left out 78 more over ₹250, over 30 minutes away or at closed restaurants",
      "Found 41 that fit",
    ]);
  });

  it("keeps the warning about an allergy no label covers", () => {
    const result = { ...found(3), warnings: ["The catalogue has no label for kiwi."] };
    expect(exampleFrom("Something", {}, result, null)?.warnings).toEqual(result.warnings);
  });
});
