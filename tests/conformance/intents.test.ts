import { describe, expect, test } from "vitest";
import { CITY_NAMES, intents } from "./oracle/dataset";
import { eaterOf, readingOf } from "./oracle/intents";
import { dish, type Eater, looselyNamed, search, whyNotInSearch } from "./oracle/oracle";
import { seat } from "./support/diner";

describe("the 40 sample intents, as data", () => {
  test.for(intents)('intent $id in $profile.city: "$text"', async (intent) => {
    const eater = eaterOf(intent);
    const reading = readingOf(intent);
    const diner = await seat(eater, { budget: intent.profile.budget });

    if ("undecidable" in reading) {
      // "make it two" with nothing ordered yet: there is no "it", so an agent has to ask.
      expect((await diner.cart()).items).toEqual([]);
      expect(await diner.refused("preview_order", {})).toMatchObject({ code: "CART_EMPTY" });
      return;
    }

    const { query, ...filters } = reading.search;
    const wanted = search(eater, reading.search).dishes;
    const got = await diner.call("search_restaurants", { ...reading.search, limit: 20 });

    if (wanted.length === 0) {
      expect(got).toMatchObject({ total_dishes: 0, total_restaurants: 0, restaurants: [] });
      return;
    }
    // A query may also match on the restaurant's name. That widens the count, never the rules.
    const allowed = search(eater, filters).dishes.filter(
      (row) => query === undefined || looselyNamed(query, row),
    );
    const offered = got.restaurants.flatMap((place) => place.dishes.map((shown) => shown.dish_id));
    expect(got.total_dishes).toBeGreaterThanOrEqual(wanted.length);
    expect(got.total_dishes).toBeLessThanOrEqual(allowed.length);
    for (const id of offered) {
      expect(whyNotInSearch(eater, filters, dish(id)), id).toEqual([]);
      expect(query === undefined || looselyNamed(query, dish(id)), `${id} for ${query}`).toBe(true);
    }
    expect(offered.some((id) => wanted.some((row) => row.id === id))).toBe(true);

    const limit = intent.expect.max_total;
    if (typeof limit === "number") {
      const [cheapest] = [...wanted].sort((a, b) => a.price - b.price);
      const cart = await diner.add(cheapest?.id ?? "", { max_total: limit });
      expect(cart.total).toBe(cheapest?.price);
      expect(cart.budget).toMatchObject({ limit, over_by: 0 });
    }
  });

  test.for(CITY_NAMES)("Chinese food with a soy allergy finds nothing in %s", async (city) => {
    const eater: Eater = { city, diet: "nonveg", allergens: ["soy"] };
    const diner = await seat(eater);

    const got = await diner.call("search_restaurants", { cuisine: "Chinese" });

    expect(search(eater, { cuisine: "Chinese" }).dishes).toEqual([]);
    expect(got).toMatchObject({ total_dishes: 0, restaurants: [] });
  });
});
