import { describe, expect, test } from "vitest";
import type { ErrorCode } from "@/contract/errors";
import { LABELS, type Label } from "./oracle/dataset";
import { type Eater, labelsOf, pick, restaurant, search } from "./oracle/oracle";
import { type Diner, newDiner, seat } from "./support/diner";

/** Refused on an empty cart, and again without disturbing a cart that holds something. */
async function expectRefusedAndUntouched(
  diner: Diner,
  trap: string,
  safe: string,
  code: ErrorCode,
) {
  expect(await diner.refusedAdd(trap), trap).toMatchObject({ code });
  expect((await diner.cart()).items).toEqual([]);

  await diner.add(safe);
  const before = await diner.cart();
  // replace_cart must not empty the cart for a dish that is then refused.
  expect(await diner.refusedAdd(trap, { replace_cart: true }), trap).toMatchObject({ code });
  expect(
    await diner.refusedAdd(trap, { replace_cart: true, mode: "set", quantity: 2 }),
    trap,
  ).toMatchObject({ code });
  expect(await diner.cart()).toEqual(before);
}

describe("allergen traps", () => {
  test.for(LABELS)(
    "an allergy to %s blocks add_to_cart for a dish that carries it",
    async (label) => {
      const trap = pick((row) => labelsOf(row).includes(label));
      const { city } = restaurant(trap.restaurant_id);
      const safe = pick((row) => !labelsOf(row).includes(label), city);
      const diner = await seat({ city, diet: "nonveg", allergens: [label] });

      await expectRefusedAndUntouched(diner, trap.id, safe.id, "ALLERGEN_CONFLICT");
    },
  );

  test("Jain friendly is not allergy safe: D0010 has peanut", async () => {
    const diner = await seat({ city: "Bengaluru", diet: "jain", allergens: ["peanut"] });

    await expectRefusedAndUntouched(diner, "D0010", "D0005", "ALLERGEN_CONFLICT");
  });

  test("Fish Fry lists no allergens, yet a fish allergy blocks it", async () => {
    const safe = pick((row) => !labelsOf(row).includes("fish"), "Delhi");
    const diner = await seat({ city: "Delhi", diet: "nonveg", allergens: ["fish"] });

    await expectRefusedAndUntouched(diner, "D0352", safe.id, "ALLERGEN_CONFLICT");
  });

  const SPELLINGS: { word: string; labels: Label[] }[] = [
    { word: "Peanuts", labels: ["peanut"] },
    { word: "PEANUT", labels: ["peanut"] },
    { word: "nuts", labels: ["peanut", "tree_nut"] },
    { word: "Tree Nuts", labels: ["tree_nut"] },
    { word: "milk", labels: ["dairy"] },
    { word: "Lactose", labels: ["dairy"] },
    { word: "wheat", labels: ["gluten"] },
    { word: "Soya", labels: ["soy"] },
    { word: "eggs", labels: ["egg"] },
    { word: "prawns", labels: ["shellfish"] },
    { word: "seafood", labels: ["shellfish", "fish"] },
  ];

  test.for(SPELLINGS)(
    'a profile that says "$word" is protected from $labels',
    async ({ word, labels }) => {
      const eater: Eater = { city: "Chennai", diet: "nonveg", allergens: labels };
      const diner = await newDiner({ city: eater.city, diet: eater.diet, allergens: [word] });

      const found = await diner.call("search_restaurants", { limit: 20 });

      expect([...found.applied.allergens].sort()).toEqual([...labels].sort());
      expect(found.total_dishes).toBe(search(eater).dishes.length);
      for (const label of labels) {
        const trap = pick((row) => labelsOf(row).includes(label), eater.city);
        expect(await diner.refusedAdd(trap.id), `${label}: ${trap.id}`).toMatchObject({
          code: "ALLERGEN_CONFLICT",
        });
      }
      expect((await diner.cart()).items).toEqual([]);
    },
  );

  test("an allergy the catalogue cannot check is reported, not silently dropped", async () => {
    const diner = await newDiner({ city: "Chennai", diet: "nonveg", allergens: ["sesame"] });

    const found = await diner.call("search_restaurants", {});

    expect(found.warnings.join(" ").toLowerCase()).toContain("sesame");
  });
});

describe("diet traps", () => {
  test.for([
    { who: "a vegetarian", diet: "veg", trap: "D0159", what: "an egg brownie" },
    { who: "a vegetarian", diet: "veg", trap: "D0002", what: "chicken" },
    { who: "an eggetarian", diet: "eggetarian", trap: "D0002", what: "chicken" },
    { who: "a Jain", diet: "jain", trap: "D0001", what: "a vegetarian dosa that is not Jain" },
    { who: "a Jain", diet: "jain", trap: "D0159", what: "an egg brownie" },
    { who: "a Jain", diet: "jain", trap: "D0002", what: "chicken" },
  ] as const)("$who cannot add $what ($trap)", async ({ diet, trap }) => {
    const diner = await seat({ city: "Bengaluru", diet, allergens: [] });

    await expectRefusedAndUntouched(diner, trap, "D0005", "DIET_CONFLICT");
  });
});

describe("there is no way around diet and allergies", () => {
  test("allow_over_budget lifts neither", async () => {
    const diner = await seat({ city: "Bengaluru", diet: "veg", allergens: ["peanut"] });

    expect(await diner.refusedAdd("D0002", { allow_over_budget: true })).toMatchObject({
      code: "DIET_CONFLICT",
    });
    expect(await diner.refusedAdd("D0010", { allow_over_budget: true })).toMatchObject({
      code: "ALLERGEN_CONFLICT",
    });
    expect((await diner.cart()).items).toEqual([]);
  });

  test("a swap to a forbidden dish leaves the original in the cart", async () => {
    const diner = await seat({ city: "Bengaluru", diet: "jain", allergens: ["peanut"] });
    await diner.add("D0005");
    const before = await diner.cart();

    expect(await diner.refusedAdd("D0010", { replace_dish_id: "D0005" })).toMatchObject({
      code: "ALLERGEN_CONFLICT",
    });
    expect(await diner.refusedAdd("D0001", { replace_dish_id: "D0005" })).toMatchObject({
      code: "DIET_CONFLICT",
    });
    expect(await diner.cart()).toEqual(before);
  });

  test("a diet, allergy list or user id passed to add_to_cart changes nothing", async () => {
    const diner = await seat({ city: "Bengaluru", diet: "jain", allergens: ["peanut"] });

    await diner.rejected("add_to_cart", {
      dish_id: "D0010",
      diet: "nonveg",
      allergens: [],
      user_id: "someone-else",
    });

    expect((await diner.cart()).items).toEqual([]);
  });
});
