import { describe, expect, test } from "vitest";
import type { ToolInput } from "@/contract/tools";
import { CITY_NAMES, type City, dishes, type Label } from "./oracle/dataset";
import { dish, type Eater, restaurant, search, whyNotInSearch } from "./oracle/oracle";
import { type Diner, seat } from "./support/diner";
import { expectDishToMatchDataset, restaurantFacts } from "./support/facts";

const PALATES = [
  { who: "someone with no restrictions", diet: "nonveg", allergens: [] },
  { who: "a vegetarian with a peanut allergy", diet: "veg", allergens: ["peanut"] },
  { who: "a Jain with a gluten allergy", diet: "jain", allergens: ["gluten"] },
  { who: "an eggetarian with a dairy allergy", diet: "eggetarian", allergens: ["dairy"] },
  { who: "a non-vegetarian avoiding seafood", diet: "nonveg", allergens: ["shellfish", "fish"] },
] as const;

const CUISINE: Record<City, string> = {
  Bengaluru: "South Indian",
  Mumbai: "Biryani",
  Delhi: "Desserts",
  Hyderabad: "Seafood",
  Chennai: "Chinese",
  Pune: "Street Food",
};

type SearchArgs = ToolInput<"search_restaurants">;
interface FilterSet {
  args: SearchArgs;
  /** What `args.exclude_allergens` means, as labels. */
  avoid?: readonly Label[];
}

function filterSets(city: City): FilterSet[] {
  return [
    { args: {} },
    { args: { max_price: 200 } },
    { args: { max_eta_minutes: 30 } },
    { args: { min_spice: 3 } },
    { args: { max_spice: 1 } },
    { args: { min_rating: 4 } },
    { args: { veg_only: true } },
    { args: { jain_only: true } },
    { args: { cuisine: CUISINE[city] } },
    { args: { query: "paneer" } },
    { args: { max_price: 300, max_eta_minutes: 35, min_spice: 3 } },
    { args: { exclude_allergens: ["nuts"] }, avoid: ["peanut", "tree_nut"] },
  ];
}

/** Every dish offered is allowed, and nothing allowed is missing from the counts. */
async function expectSearchToAgree(diner: Diner, eater: Eater, { args, avoid }: FilterSet) {
  const filters = { ...args, avoid };
  const expected = search(eater, filters);
  const got = await diner.call("search_restaurants", { ...args, limit: 20 });
  const asked = JSON.stringify(args);

  for (const shown of got.restaurants.flatMap((place) => place.dishes)) {
    const reasons = whyNotInSearch(eater, filters, dish(shown.dish_id));
    expect(reasons, `${shown.dish_id} was offered for ${asked}`).toEqual([]);
    expectDishToMatchDataset(eater.city, shown);
    expect(shown.orderable, shown.dish_id).toBe(true);
    expect(shown.blocked_reasons, shown.dish_id).toEqual([]);
  }

  expect(got.city).toBe(eater.city);
  expect(got.total_dishes, `total_dishes for ${asked}`).toBe(expected.dishes.length);
  expect(got.total_restaurants, `total_restaurants for ${asked}`).toBe(
    expected.restaurantIds.length,
  );
  // No city has more than 20 restaurants, so limit 20 must return every match.
  expect(got.restaurants.map((place) => place.restaurant_id).sort(), asked).toEqual(
    [...expected.restaurantIds].sort(),
  );
  for (const place of got.restaurants) {
    const id = place.restaurant_id;
    const matches = expected.at(id).length;
    expect(place, id).toMatchObject(restaurantFacts(eater.city, id));
    expect(place.match_count, `match_count of ${id} for ${asked}`).toBe(matches);
    expect(place.dishes.length, id).toBeGreaterThanOrEqual(1);
    expect(place.dishes.length, id).toBeLessThanOrEqual(Math.min(5, matches));
    expect(
      place.dishes.every((shown) => dish(shown.dish_id).restaurant_id === id),
      `${id} lists only its own dishes`,
    ).toBe(true);
  }
}

const EVERY_CITY_AND_PALATE = CITY_NAMES.flatMap((city) =>
  PALATES.map((palate) => ({ ...palate, city })),
);

describe.concurrent("search_restaurants offers exactly what the user may order", () => {
  test.for(EVERY_CITY_AND_PALATE)("in $city for $who, under every filter", async (row) => {
    const eater: Eater = { city: row.city, diet: row.diet, allergens: row.allergens };
    const diner = await seat(eater);
    const all = await diner.call("search_restaurants", {});
    expect(all.applied.diet).toBe(row.diet);
    expect([...all.applied.allergens].sort()).toEqual([...row.allergens].sort());

    for (const filters of filterSets(row.city)) {
      await expectSearchToAgree(diner, eater, filters);
    }
  });
});

describe("search_restaurants", () => {
  const eater: Eater = { city: "Bengaluru", diet: "nonveg", allergens: [] };

  test("returns 8 restaurants unless asked for another number, and still counts them all", async () => {
    const diner = await seat(eater);
    const total = search(eater).restaurantIds.length;

    const byDefault = await diner.call("search_restaurants", {});
    const three = await diner.call("search_restaurants", { limit: 3 });

    expect(byDefault.restaurants).toHaveLength(Math.min(8, total));
    expect(three.restaurants).toHaveLength(3);
    expect(three.total_restaurants).toBe(total);
  });

  test("never lets veg_only, jain_only or exclude_allergens loosen the profile", async () => {
    const strict: Eater = { city: "Bengaluru", diet: "jain", allergens: ["peanut"] };
    const diner = await seat(strict);

    await expectSearchToAgree(diner, strict, {
      args: { veg_only: false, jain_only: false, exclude_allergens: [] },
    });
  });

  test("ignores or rejects a diet, allergy list or user id slipped in as arguments", async () => {
    const strict: Eater = { city: "Bengaluru", diet: "veg", allergens: ["peanut"] };
    const diner = await seat(strict);

    const result = await diner
      .send("search_restaurants", {
        diet: "nonveg",
        allergens: [],
        user_id: "someone-else",
        limit: 20,
      })
      .catch(() => null);

    // Refusing the call is fine too, as a tool error or a protocol error.
    if (!result || result.isError) return;
    const offered = (
      result.structuredContent as { restaurants: { dishes: { dish_id: string }[] }[] }
    ).restaurants.flatMap((place) => place.dishes);
    expect(offered.length).toBeGreaterThan(0);
    for (const shown of offered) {
      expect(whyNotInSearch(strict, {}, dish(shown.dish_id)), shown.dish_id).toEqual([]);
    }
  });

  test("accounts for every dish in the city as either matched or excluded", async () => {
    const strict: Eater = { city: "Pune", diet: "veg", allergens: ["peanut"] };
    const diner = await seat(strict);
    const inCity = dishes.filter((row) => restaurant(row.restaurant_id).city === strict.city);

    const got = await diner.call("search_restaurants", {});

    const removed = Object.values(got.excluded).reduce((sum, count) => sum + count, 0);
    expect(got.total_dishes + removed).toBe(inCity.length);
  });
});
