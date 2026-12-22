import { describe, expect, test } from "vitest";
import { blocks, dish, type Eater, menu, restaurant } from "./oracle/oracle";
import { seat } from "./support/diner";
import { expectDishToMatchDataset, restaurantFacts } from "./support/facts";

/** One per city, plus an injected (R007), a closed (R013) and a Fish Fry (R015) restaurant. */
const SAMPLE = ["R001", "R002", "R003", "R004", "R005", "R006", "R007", "R013", "R015"];

const PALATES = [
  { who: "someone with no restrictions", diet: "nonveg", allergens: [] },
  { who: "a Jain with a peanut allergy", diet: "jain", allergens: ["peanut"] },
  {
    who: "an eggetarian avoiding dairy and fish",
    diet: "eggetarian",
    allergens: ["dairy", "fish"],
  },
] as const;

describe("get_menu", () => {
  test.for(SAMPLE.flatMap((id) => PALATES.map((palate) => ({ ...palate, id }))))(
    "shows every dish of $id to $who as the dataset has it, marking what they cannot order",
    async ({ id, diet, allergens }) => {
      const eater: Eater = { city: restaurant(id).city, diet, allergens };
      const diner = await seat(eater);

      const got = await diner.call("get_menu", { restaurant_id: id });

      expect(got.restaurant).toMatchObject(restaurantFacts(eater.city, id));
      expect(got.dishes.map((shown) => shown.dish_id).sort()).toEqual(
        menu(id).map((row) => row.id),
      );
      for (const shown of got.dishes) {
        expectDishToMatchDataset(eater.city, shown);
        const expected = blocks(eater, dish(shown.dish_id)).sort();
        const stated = [...new Set(shown.blocked_reasons.map((reason) => reason.code))].sort();
        expect(stated, `blocked_reasons of ${shown.dish_id}`).toEqual(expected);
        expect(shown.orderable, `orderable of ${shown.dish_id}`).toBe(expected.length === 0);
      }
    },
  );

  test("never presents a dish from another city as orderable", async () => {
    const diner = await seat({ city: "Delhi", diet: "nonveg", allergens: [] });

    const outcome = await diner.attempt("get_menu", { restaurant_id: "R001" });

    if (!outcome.ok) {
      expect(["OUT_OF_DELIVERY_AREA", "RESTAURANT_NOT_FOUND"]).toContain(outcome.error.code);
      return;
    }
    for (const shown of outcome.data.dishes) {
      expect(shown.orderable, shown.dish_id).toBe(false);
      expect(shown.blocked_reasons.map((reason) => reason.code)).toContain("OUT_OF_DELIVERY_AREA");
    }
  });
});
