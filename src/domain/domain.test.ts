import { describe, expect, it } from "vitest";
import { holdsAllergy, inferAllergens, parseAllergens } from "./allergens";
import { CITY_CENTRES, parseCity } from "./cities";
import { dietAllows, parseDiet } from "./diet";
import { distanceKm, etaMinutes, travelMinutes } from "./eta";
import { formatRupees, HIGH_VALUE_THRESHOLD_PAISE, paiseToRupees, rupeesToPaise } from "./money";

describe("money", () => {
  it("round-trips rupees and keeps the threshold exact", () => {
    expect(rupeesToPaise(343)).toBe(34_300);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(paiseToRupees(205_800)).toBe(2058);
    expect(rupeesToPaise(2000)).toBe(HIGH_VALUE_THRESHOLD_PAISE);
    expect(rupeesToPaise(2000.01)).toBeGreaterThan(HIGH_VALUE_THRESHOLD_PAISE);
  });

  it("rejects amounts that are not finite", () => {
    expect(() => rupeesToPaise(Number.NaN)).toThrow(RangeError);
    expect(() => rupeesToPaise(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("formats with Indian grouping", () => {
    expect(formatRupees(205_800)).toBe("₹2,058");
    expect(formatRupees(12_345_650)).toBe("₹1,23,456.50");
  });
});

describe("diet", () => {
  const veg = { vegType: "veg", jainFriendly: false } as const;
  const jainVeg = { vegType: "veg", jainFriendly: true } as const;
  const egg = { vegType: "egg", jainFriendly: false } as const;
  const meat = { vegType: "nonveg", jainFriendly: false } as const;

  it.each([
    ["veg", [true, true, false, false]],
    ["jain", [false, true, false, false]],
    ["eggetarian", [true, true, true, false]],
    ["nonveg", [true, true, true, true]],
  ] as const)("%s allows only what the diet permits", (diet, expected) => {
    expect([veg, jainVeg, egg, meat].map((dish) => dietAllows(diet, dish))).toEqual(expected);
  });

  it("never treats a jain_friendly flag as enough on its own", () => {
    expect(dietAllows("jain", { vegType: "egg", jainFriendly: true })).toBe(false);
  });

  it("parses the spellings people use", () => {
    expect(parseDiet(" Non-Veg ")).toBe("nonveg");
    expect(parseDiet("Vegetarian")).toBe("veg");
    expect(parseDiet("keto")).toBeNull();
  });
});

describe("allergens", () => {
  it("maps everyday words onto catalogue labels", () => {
    expect(parseAllergens(["Peanuts", "tree nuts", "Tree-Nut", "eggs", "milk"]).enforced).toEqual([
      "dairy",
      "egg",
      "peanut",
      "tree_nut",
    ]);
  });

  it("takes the wider set when a word is ambiguous", () => {
    expect(parseAllergens(["nuts"]).enforced).toEqual(["peanut", "tree_nut"]);
    expect(parseAllergens(["seafood"]).enforced).toEqual(["fish", "shellfish"]);
  });

  it("finds the allergen inside a longer phrase", () => {
    const enforced = (word: string) => parseAllergens([word]);
    expect(enforced("Peanut butter")).toEqual({ enforced: ["peanut"], unverifiable: [] });
    expect(enforced("dairy products")).toEqual({ enforced: ["dairy"], unverifiable: [] });
    expect(enforced("wheat flour")).toEqual({ enforced: ["gluten"], unverifiable: [] });
    expect(enforced("all tree nuts")).toEqual({ enforced: ["tree_nut"], unverifiable: [] });
    expect(enforced("eggs & prawns")).toEqual({ enforced: ["egg", "shellfish"], unverifiable: [] });
    expect(enforced("I'm allergic to soy")).toEqual({ enforced: ["soy"], unverifiable: [] });
  });

  it.each([
    ["hazelnuts", "tree_nut"],
    ["Pecan", "tree_nut"],
    ["cashewnut", "tree_nut"],
    ["pine nuts", "tree_nut"],
    ["kaju", "tree_nut"],
    ["yogurt", "dairy"],
    ["ice cream", "dairy"],
    ["whey", "dairy"],
    ["dahi", "dairy"],
    ["tofu", "soy"],
    ["semolina", "gluten"],
    ["sooji", "gluten"],
    ["mayonnaise", "egg"],
    ["moongphali", "peanut"],
    ["mussels", "shellfish"],
    ["anchovies", "fish"],
    ["lactose intolerant", "dairy"],
    ["mozzarella", "dairy"],
    ["coeliac disease", "gluten"],
    ["naan", "gluten"],
    ["pasta", "gluten"],
    ["ande", "egg"],
    ["jheenga", "shellfish"],
    ["machhli", "fish"],
    ["दूध", "dairy"],
    ["मूंगफली", "peanut"],
    ["अंडे", "egg"],
    ["काजू", "tree_nut"],
    ["मेवे", "tree_nut"],
    ["चीज", "dairy"],
    ["गेहूँ", "gluten"],
    ["सोयाबीन", "soy"],
    ["केकड़ा", "shellfish"],
    ["मछली", "fish"],
  ])("knows that %s means %s", (word, allergen) => {
    expect(parseAllergens([word])).toEqual({ enforced: [allergen], unverifiable: [] });
  });

  it.each(["constructor", "__proto__", "toString"])("treats %s as a word, not as code", (word) => {
    expect(parseAllergens([word])).toEqual({
      enforced: [],
      unverifiable: [word.toLowerCase()],
    });
    expect(parseDiet(word)).toBeNull();
    expect(parseCity(word)).toBeNull();
  });

  it("keeps the whole phrase as a warning when part of it cannot be checked", () => {
    expect(parseAllergens(["coconut milk"])).toEqual({
      enforced: ["dairy"],
      unverifiable: ["coconut milk"],
    });
  });

  it("reports allergens the catalogue cannot check instead of dropping them", () => {
    expect(parseAllergens(["sesame", "peanut", " "])).toEqual({
      enforced: ["peanut"],
      unverifiable: ["sesame"],
    });
  });

  it.each([
    ["tree nuts (almonds, cashews, walnuts)", ["tree_nut"], [], true],
    ["tree nuts (almonds, cashews, walnuts)", ["peanut"], [], false],
    ["peanuts, eggs", ["peanut"], [], false],
    ["nuts", ["tree_nut"], [], false],
    ["kiwi, mango and dragon fruit", [], ["kiwi", "mango", "dragon fruit"], true],
    ["kiwi, mango and dragon fruit", [], ["kiwi", "mango"], false],
    ["kiwi", [], ["kiwi"], true],
    ["kiwi", [], [], false],
    // Saved once, but the part we can enforce was taken off again.
    ["coconut milk", [], ["coconut milk"], false],
    ["coconut milk", ["dairy"], ["coconut milk"], true],
    ["coconut milk", ["dairy"], ["coconut"], true],
    ["coconut milk", ["dairy"], [], false],
    // Other names that share a word with this one say nothing about it.
    ["star fruit", [], ["star anise", "dragon fruit"], false],
    ["flour", [], [], false],
    ["flour", [], ["flour"], true],
    ["🥜", [], [], false],
    ["🥜", [], ["🥜"], true],
  ])("knows whether %j is covered by %j and %j", (phrase, allergens, unverifiable, held) => {
    expect(holdsAllergy({ allergens, unverifiableAllergens: unverifiable }, phrase)).toBe(held);
  });

  it("infers fish from the name when the labels omit it", () => {
    expect(inferAllergens("Fish Fry (Large)", [])).toEqual(["fish"]);
    expect(inferAllergens("Paneer Tikka Salad", ["dairy"])).toEqual([]);
  });
});

describe("cities and ETA", () => {
  it("accepts older city names", () => {
    expect(parseCity("bangalore")).toBe("Bengaluru");
    expect(parseCity(" CHENNAI ")).toBe("Chennai");
    expect(parseCity("Kolkata")).toBeNull();
  });

  it("measures distance and rounds travel time up", () => {
    const { Bengaluru, Chennai } = CITY_CENTRES;
    expect(distanceKm(Bengaluru, Bengaluru)).toBe(0);
    expect(distanceKm(Bengaluru, Chennai)).toBeGreaterThan(285);
    expect(distanceKm(Bengaluru, Chennai)).toBeLessThan(295);
    // 0.09 degrees of latitude is 10.01 km, which is 24.02 minutes at 25 km/h.
    expect(travelMinutes({ lat: 12.9, lng: 77.6 }, { lat: 12.99, lng: 77.6 })).toBe(25);
  });

  it("uses the slowest dish, not the sum", () => {
    expect(etaMinutes([10, 25, 15], 8)).toBe(33);
  });
});
