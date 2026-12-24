import { describe, expect, it } from "vitest";
import type { Dish } from "@/contract/tools";
import { groupVersions, priceRange, topRatedFirst } from "./versions";

let next = 0;
function dish(name: string, change: Partial<Dish> = {}): Dish {
  next += 1;
  return {
    dish_id: `D${next}`,
    name,
    price: 200,
    veg_type: "veg",
    jain_friendly: true,
    spice_level: 1,
    allergens: [],
    inferred_allergens: [],
    prep_minutes: 10,
    eta_minutes: 30,
    rating: 4,
    orderable: true,
    blocked_reasons: [],
    ...change,
  };
}
const names = (dishes: Dish[]) =>
  groupVersions(dishes).map((group) => [group.name, group.versions.length]);

describe("groupVersions", () => {
  it("puts sizes and repeats of one dish together, and keeps different dishes apart", () => {
    const menu = [
      dish("Medu Vada"),
      dish("Masala Dosa (Large)"),
      dish("Medu Vada"),
      dish("Medu Vada (Combo)"),
      dish("Mysore Masala Dosa"),
    ];
    expect(names(menu)).toEqual([
      ["Medu Vada", 3],
      ["Masala Dosa", 1],
      ["Mysore Masala Dosa", 1],
    ]);
  });

  it("leaves out only the size, so a thali keeps the kind it is", () => {
    const thalis = [dish("Veg Thali (Coastal) (Combo)"), dish("Veg Thali (Coastal)")];
    expect(names(thalis)).toEqual([["Veg Thali (Coastal)", 2]]);
  });

  it("keeps the order it was given, and the first version leads", () => {
    const [cheap, other, dear] = [
      dish("Rava Upma", { price: 90 }),
      dish("Idli Sambar"),
      dish("Rava Upma (Large)", { price: 300 }),
    ];
    const groups = groupVersions([cheap, other, dear]);
    expect(groups.map((group) => group.versions)).toEqual([[cheap, dear], [other]]);
  });

  it.each<[string, Partial<Dish>]>([
    ["allergens", { allergens: ["peanut"] }],
    ["allergens worked out from the name", { inferred_allergens: ["soy"] }],
    ["diet", { veg_type: "egg" }],
    ["Jain status", { jain_friendly: false }],
    ["whether it can be ordered", { orderable: false }],
  ])("never puts two dishes together when they differ in %s", (_, change) => {
    expect(names([dish("Poha"), dish("Poha (Large)", change)])).toHaveLength(2);
  });

  it("reads the same allergens as the same in any order", () => {
    const pair = [
      dish("Poha", { allergens: ["dairy", "gluten"] }),
      dish("Poha", { allergens: ["gluten", "dairy"] }),
    ];
    expect(names(pair)).toEqual([["Poha", 2]]);
  });
});

describe("priceRange", () => {
  it.each([
    [[120, 80, 200], " from ₹80"],
    [[80, 80], ", all ₹80"],
  ])("says what versions at %j cost", (prices, words) => {
    const [group] = groupVersions(prices.map((price) => dish("Poha", { price })));
    expect(group && priceRange(group)).toBe(words);
  });
});

describe("topRatedFirst", () => {
  it("sorts by rating, then by time, and leaves the menu it was given alone", () => {
    const menu = [
      dish("A", { rating: 4.1 }),
      dish("B", { rating: 4.8, eta_minutes: 40 }),
      dish("C", { rating: 4.8, eta_minutes: 25 }),
    ];
    expect(topRatedFirst(menu).map(({ name }) => name)).toEqual(["C", "B", "A"]);
    expect(menu.map(({ name }) => name)).toEqual(["A", "B", "C"]);
  });
});
