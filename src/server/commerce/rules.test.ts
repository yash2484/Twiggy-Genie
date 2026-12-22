import { describe, expect, it } from "vitest";
import { ALLERGENS, type Allergen } from "@/domain/allergens";
import { DIETS, type Diet, type VegType } from "@/domain/diet";
import { spendingLimit } from "./budget";
import { checkEligibility, narrowestDiet, refusal } from "./eligibility";
import { matchesWord, queryWords } from "./query-words";
import { buildSchedule, orderProgress } from "./schedule";

const restaurant = {
  id: "R001",
  name: "Chaat Hub 1",
  city: "Bengaluru",
  isOpen: true,
  openHours: "10:00-23:00",
} as const;

function dish(
  name: string,
  vegType: VegType,
  jainFriendly: boolean,
  allergens: Allergen[],
  inferredAllergens: Allergen[] = [],
) {
  return { id: "D0001", name, vegType, jainFriendly, allergens, inferredAllergens };
}

const limits = (diet: Diet, allergens: Allergen[] = []) => ({
  city: "Bengaluru" as const,
  diet,
  allergens,
});

describe("eligibility", () => {
  const kinds = {
    veg: dish("Masala Dosa", "veg", false, []),
    jainVeg: dish("Jeera Rice", "veg", true, []),
    egg: dish("Egg Biryani", "egg", false, []),
    meat: dish("Rogan Josh", "nonveg", false, []),
    // No dish in the catalogue looks like this. The flag alone must not be enough.
    mislabelled: dish("Egg Curry", "egg", true, []),
  };
  const allowed: Record<Diet, (keyof typeof kinds)[]> = {
    veg: ["veg", "jainVeg"],
    jain: ["jainVeg"],
    eggetarian: ["veg", "jainVeg", "egg", "mislabelled"],
    nonveg: ["veg", "jainVeg", "egg", "meat", "mislabelled"],
  };

  it.each(DIETS)("%s accepts exactly the dishes that diet permits", (diet) => {
    for (const [kind, subject] of Object.entries(kinds)) {
      const codes = checkEligibility({ limits: limits(diet), restaurant, dishes: [subject] }).map(
        (violation) => violation.code,
      );
      const expected = allowed[diet].includes(kind as keyof typeof kinds) ? [] : ["DIET_CONFLICT"];
      expect(codes, `${diet} and ${kind}`).toEqual(expected);
    }
  });

  it.each(DIETS.flatMap((diet) => ALLERGENS.map((allergen) => [diet, allergen] as const)))(
    "%s user allergic to %s: listed and inferred labels both refuse, others pass",
    (diet, allergen) => {
      const check = (subject: ReturnType<typeof dish>) =>
        checkEligibility({ limits: limits(diet, [allergen]), restaurant, dishes: [subject] });

      expect(check(dish("Listed", "veg", true, [allergen]))).toMatchObject([
        { code: "ALLERGEN_CONFLICT", dish_id: "D0001", details: { allergens: [allergen] } },
      ]);
      expect(check(dish("Inferred", "veg", true, [], [allergen]))).toMatchObject([
        { code: "ALLERGEN_CONFLICT", details: { allergens: [allergen] } },
      ]);
      const others = ALLERGENS.filter((other) => other !== allergen);
      expect(check(dish("Other", "veg", true, others))).toEqual([]);
    },
  );

  it("checks allergens even when the diet is fine: a Jain dish can contain peanut", () => {
    const chikki = dish("Peanut Chikki", "veg", true, ["peanut"]);
    expect(
      checkEligibility({ limits: limits("jain", ["peanut"]), restaurant, dishes: [chikki] }).map(
        (violation) => violation.code,
      ),
    ).toEqual(["ALLERGEN_CONFLICT"]);
    expect(checkEligibility({ limits: limits("jain"), restaurant, dishes: [chikki] })).toEqual([]);
  });

  it("reports restaurant problems once, then every dish problem", () => {
    const violations = checkEligibility({
      limits: { city: "Pune", diet: "veg", allergens: ["fish"] },
      restaurant: { ...restaurant, isOpen: false },
      dishes: [dish("Fish Fry", "nonveg", false, [], ["fish"]), { ...kinds.egg, id: "D0002" }],
    });
    expect(violations.map((violation) => [violation.code, violation.dish_id])).toEqual([
      ["RESTAURANT_CLOSED", null],
      ["OUT_OF_DELIVERY_AREA", null],
      ["DIET_CONFLICT", "D0001"],
      ["ALLERGEN_CONFLICT", "D0001"],
      ["DIET_CONFLICT", "D0002"],
    ]);
    const error = refusal(violations);
    expect(error.code).toBe("RESTAURANT_CLOSED");
    expect(error.details.codes).toEqual([
      "RESTAURANT_CLOSED",
      "OUT_OF_DELIVERY_AREA",
      "DIET_CONFLICT",
      "ALLERGEN_CONFLICT",
    ]);
  });

  it("lets a request narrow the diet but never widen it", () => {
    expect(narrowestDiet("nonveg", "veg")).toBe("veg");
    expect(narrowestDiet("jain", "veg")).toBe("jain");
    expect(narrowestDiet("eggetarian")).toBe("eggetarian");
  });
});

describe("spending limit", () => {
  it("is the lower of the profile budget and the stated cap", () => {
    expect(spendingLimit(null, null)).toEqual({ limitPaise: null, source: null });
    expect(spendingLimit(50_000, null)).toEqual({ limitPaise: 50_000, source: "profile" });
    expect(spendingLimit(null, 30_000)).toEqual({ limitPaise: 30_000, source: "request" });
    expect(spendingLimit(50_000, 30_000)).toEqual({ limitPaise: 30_000, source: "request" });
    expect(spendingLimit(50_000, 90_000)).toEqual({ limitPaise: 50_000, source: "profile" });
  });
});

describe("query words", () => {
  it("drops filler and keeps words that carry meaning", () => {
    expect(queryWords("Some DOSA dishes, please")).toEqual(["dosa"]);
    expect(queryWords("food")).toEqual([]);
    // Dropping "without" would turn a refusal into a request.
    expect(queryWords("curry without onion")).toEqual(["curry", "without", "onion"]);
  });

  it.each([
    ["biryanis", "Paneer Biryani (Large)", true],
    ["noodle", "Veg Hakka Noodles", true],
    ["fries", "Fish Fry", true],
    ["dessert", "Desserts", true],
    ["egg", "Veggie Bowl", false],
    ["dosa", "Vada Pav", false],
  ])("%s against %s is %s", (word, text, expected) => {
    expect(matchesWord(word, text)).toBe(expected);
  });
});

describe("order schedule", () => {
  const placedAt = new Date("2026-12-22T10:00:00.000Z");
  // Preparing at 60 s, out at 60 + 5 x 10 = 110 s, delivered at 110 + 5 x 20 = 210 s.
  const order = { ...buildSchedule(placedAt, 10, 20), cancelledAt: null };
  const at = (seconds: number) => new Date(placedAt.getTime() + seconds * 1000);

  it.each([
    [0, "PLACED", "ACCEPTED", 15, true],
    [14.999, "PLACED", "ACCEPTED", 1, true],
    [15, "ACCEPTED", "PREPARING", 45, true],
    [59.999, "ACCEPTED", "PREPARING", 1, true],
    [60, "PREPARING", "OUT_FOR_DELIVERY", 50, false],
    [109.999, "PREPARING", "OUT_FOR_DELIVERY", 1, false],
    [110, "OUT_FOR_DELIVERY", "DELIVERED", 100, false],
    [209.999, "OUT_FOR_DELIVERY", "DELIVERED", 1, false],
    [210, "DELIVERED", null, null, false],
    [1_000_000, "DELIVERED", null, null, false],
  ])("at %s s the order is %s", (seconds, status, next, inSeconds, cancellable) => {
    const progress = orderProgress(order, at(seconds));
    expect(progress).toMatchObject({
      status,
      next_status: next,
      next_status_in_seconds: inSeconds,
      cancellable,
    });
    expect(progress.timeline.filter((step) => step.reached).at(-1)?.status).toBe(status);
  });

  it("lets a cancellation win over the rest of the schedule", () => {
    const progress = orderProgress({ ...order, cancelledAt: at(20) }, at(500));
    expect(progress).toMatchObject({ status: "CANCELLED", next_status: null, cancellable: false });
    expect(progress.timeline.map((step) => step.status)).toEqual([
      "PLACED",
      "ACCEPTED",
      "CANCELLED",
    ]);
  });
});
