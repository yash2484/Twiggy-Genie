import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, count, eq, like, or } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CITIES } from "@/domain/cities";
import { dietAllows } from "@/domain/diet";
import { DATASET_DIR } from "@/server/catalog/dataset";
import { dishes, restaurants } from "@/server/db/schema";
import { newCustomer, seedCatalogue } from "./support/commerce";
import { createTestDb } from "./support/db";

const { db, pool } = createTestDb();
beforeAll(() => seedCatalogue(db));
afterAll(() => pool.end());

const PLANTED = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];

describe("search_restaurants", () => {
  it("returns only the user's city, open places and dishes the profile allows", async () => {
    const user = await newCustomer(db, { diet: "jain", city: "Delhi", allergens: ["peanut"] });
    const result = await user.call("search_restaurants", { limit: 20 });
    expect(result.city).toBe("Delhi");
    expect(result.applied).toEqual({ diet: "jain", allergens: ["peanut"] });
    expect(result.restaurants.length).toBeGreaterThan(0);
    for (const restaurant of result.restaurants) {
      expect(restaurant).toMatchObject({ city: "Delhi", is_open: true });
      expect(restaurant.dishes.length).toBe(Math.min(5, restaurant.match_count));
      for (const dish of restaurant.dishes) {
        expect(dish).toMatchObject({ veg_type: "veg", jain_friendly: true, orderable: true });
        expect(dish.allergens).not.toContain("peanut");
        expect(dish.eta_minutes).toBe(dish.prep_minutes + restaurant.travel_minutes);
      }
    }
  });

  it("requires every filter to hold for the same dish", async () => {
    const user = await newCustomer(db, { diet: "veg", allergens: ["peanut"] });
    const spicy = { max_price: 300, max_eta_minutes: 30, min_spice: 3 };
    const result = await user.call("search_restaurants", spicy);
    // Both totals were counted from the raw dataset files, without this code.
    expect(result.total_dishes).toBe(11);
    const hotter = await user.call("search_restaurants", { ...spicy, min_spice: 4 });
    expect(hotter.total_dishes).toBe(6);
    for (const dish of result.restaurants.flatMap((restaurant) => restaurant.dishes)) {
      expect(dish.price).toBeLessThanOrEqual(300);
      expect(dish.spice_level).toBeGreaterThanOrEqual(3);
      expect(dish.eta_minutes).toBeLessThanOrEqual(30);
      expect(dish.veg_type).toBe("veg");
      expect(dish.allergens).not.toContain("peanut");
    }
  });

  it("matches every meaningful word, ignoring case, plurals and filler", async () => {
    const user = await newCustomer(db, { city: "Mumbai" });
    const plain = await user.call("search_restaurants", { query: "paneer biryani" });
    const chatty = await user.call("search_restaurants", { query: "some PANEER Biryanis dishes" });
    expect(plain.total_dishes).toBeGreaterThan(0);
    expect(chatty).toEqual(plain);
    expect(plain.restaurants[0]?.dishes[0]?.name).toMatch(/^Paneer Biryani/);
  });

  it("does not take a kitchen's name for the food it sells", async () => {
    // Biryani Express 93 in Delhi sells chicken kathi rolls and no biryani.
    const user = await newCustomer(db, { city: "Delhi" });
    const food = await user.call("search_restaurants", { query: "chicken biryani" });
    expect(food.total_dishes).toBe(0);
    const kitchen = await user.call("search_restaurants", { query: "Biryani Express" });
    expect(kitchen.restaurants.map(({ name }) => name)).toContain("Biryani Express 93");
  });

  it("finds one dish at a kitchen named in the same breath", async () => {
    const user = await newCustomer(db, { city: "Delhi" });
    const result = await user.call("search_restaurants", {
      query: "kathi roll from Biryani Express 93",
    });
    expect(result.restaurants).toHaveLength(1);
    for (const dish of result.restaurants[0]?.dishes ?? []) expect(dish.name).toMatch(/Kathi Roll/);
  });

  it("finds nothing for a restaurant that does not exist instead of a near match", async () => {
    const user = await newCustomer(db);
    const result = await user.call("search_restaurants", { query: "Spice House 7" });
    expect(result).toMatchObject({ restaurants: [], total_restaurants: 0, total_dishes: 0 });
  });

  it("explains an empty result with the rule that removed the dishes", async () => {
    const user = await newCustomer(db, { allergens: ["soy"] });
    const result = await user.call("search_restaurants", { cuisine: "chinese" });
    expect(result.total_dishes).toBe(0);
    expect(result.excluded.allergen).toBeGreaterThan(0);
    const { closed, allergen, ...others } = result.excluded;
    expect(Object.values(others)).toEqual([0, 0, 0, 0]);
  });

  it("counts every matching dish exactly once, as a result or under one exclusion", async () => {
    let counted = 0;
    for (const city of CITIES) {
      const user = await newCustomer(db, { city, diet: "eggetarian", allergens: ["dairy"] });
      const result = await user.call("search_restaurants", {
        query: "biryani",
        max_price: 300,
        max_eta_minutes: 40,
        min_rating: 4,
      });
      counted += result.total_dishes;
      for (const count of Object.values(result.excluded)) counted += count;
    }
    // The word can match the dish or its cuisine. "Biryani Express" alone does not make a match.
    const [expected] = await db
      .select({ dishes: count() })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(or(like(dishes.name, "%Biryani%"), eq(restaurants.cuisine, "Biryani")));
    expect(counted).toBe(expected?.dishes);
  });

  it("lets a request narrow the diet and allergens but not loosen them", async () => {
    const user = await newCustomer(db, { diet: "veg", allergens: ["egg"] });
    const narrowed = await user.call("search_restaurants", {
      jain_only: true,
      exclude_allergens: ["Peanuts", "nuts"],
    });
    expect(narrowed.applied).toEqual({ diet: "jain", allergens: ["egg", "peanut", "tree_nut"] });
    const same = await user.call("search_restaurants", { veg_only: false, exclude_allergens: [] });
    expect(same.applied).toEqual({ diet: "veg", allergens: ["egg"] });
  });

  it("hides closed restaurants unless asked, and then marks their dishes as blocked", async () => {
    const user = await newCustomer(db);
    const open = await user.call("search_restaurants", { query: "Spice Junction 13" });
    expect(open).toMatchObject({ total_restaurants: 0, excluded: { closed: 25 } });

    const all = await user.call("search_restaurants", {
      query: "Spice Junction 13",
      include_closed: true,
    });
    expect(all.restaurants[0]).toMatchObject({ restaurant_id: "R013", is_open: false });
    expect(all.restaurants[0]?.dishes[0]).toMatchObject({
      orderable: false,
      blocked_reasons: [{ code: "RESTAURANT_CLOSED", dish_id: null }],
    });
  });

  it("sorts by the chosen key, and gives the same order every time", async () => {
    const user = await newCustomer(db, { city: "Chennai" });
    const search = (sort: "price" | "eta" | "rating" | "best_match") =>
      user.call("search_restaurants", { sort, limit: 20 });

    const cheapest = (await search("price")).restaurants.map((r) => r.dishes[0]?.price ?? 0);
    expect(cheapest).toEqual([...cheapest].sort((a, b) => a - b));
    const fastest = (await search("eta")).restaurants.map((r) => r.dishes[0]?.eta_minutes ?? 0);
    expect(fastest).toEqual([...fastest].sort((a, b) => a - b));
    const rated = (await search("rating")).restaurants.map((r) => r.rating);
    expect(rated).toEqual([...rated].sort((a, b) => b - a));
    expect(await search("best_match")).toEqual(await search("best_match"));
  });

  it("limits restaurants but still reports the full totals", async () => {
    const user = await newCustomer(db, { city: "Pune" });
    const result = await user.call("search_restaurants", { limit: 2 });
    expect(result.restaurants).toHaveLength(2);
    expect(result).toMatchObject({ total_restaurants: 19, total_dishes: 475 });
    expect((await user.call("search_restaurants", {})).restaurants).toHaveLength(8);
  });

  it("warns about allergens the catalogue cannot check", async () => {
    const user = await newCustomer(db, { allergens: ["sesame"] });
    const fromProfile = await user.call("search_restaurants", {});
    expect(fromProfile.warnings.join()).toMatch(/sesame/);
    const fromRequest = await user.call("search_restaurants", { exclude_allergens: ["mustard"] });
    expect(fromRequest.warnings.join()).toMatch(/mustard.*sesame/);
    const plain = await newCustomer(db);
    expect((await plain.call("search_restaurants", {})).warnings).toEqual([]);
  });
});

describe("get_menu", () => {
  it("lists all 25 dishes of R001 with their ids and prices", async () => {
    const user = await newCustomer(db);
    const menu = await user.call("get_menu", { restaurant_id: " r001 " });
    expect(menu.restaurant.restaurant_id).toBe("R001");
    expect(menu.dishes).toHaveLength(25);
    expect(menu.dishes[0]).toMatchObject({
      dish_id: "D0001",
      name: "Mysore Masala Dosa",
      price: 343,
      orderable: true,
      blocked_reasons: [],
    });
  });

  it("agrees with the diet and allergen rules on every dish", async () => {
    const user = await newCustomer(db, { diet: "veg", allergens: ["gluten"] });
    const menu = await user.call("get_menu", { restaurant_id: "R001" });
    for (const dish of menu.dishes) {
      const dietOk = dietAllows("veg", { vegType: dish.veg_type, jainFriendly: false });
      const allergenOk = !dish.allergens.includes("gluten");
      expect(dish.blocked_reasons.map((reason) => reason.code)).toEqual([
        ...(dietOk ? [] : ["DIET_CONFLICT"]),
        ...(allergenOk ? [] : ["ALLERGEN_CONFLICT"]),
      ]);
      expect(dish.orderable).toBe(dietOk && allergenOk);
    }
  });

  it("blocks Fish Fry for a fish allergy although the catalogue lists no allergen", async () => {
    const [fishFry] = await db
      .select({ id: dishes.id, restaurantId: dishes.restaurantId })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(and(like(dishes.name, "Fish Fry%"), eq(restaurants.city, "Mumbai")))
      .limit(1);
    const user = await newCustomer(db, { city: "Mumbai", allergens: ["fish"] });
    const menu = await user.call("get_menu", { restaurant_id: fishFry?.restaurantId ?? "" });
    expect(menu.dishes.find((dish) => dish.dish_id === fishFry?.id)).toMatchObject({
      allergens: [],
      inferred_allergens: ["fish"],
      orderable: false,
      blocked_reasons: [{ code: "ALLERGEN_CONFLICT" }],
    });
  });

  it("shows menus from closed and faraway restaurants, with every dish blocked", async () => {
    const user = await newCustomer(db);
    const closed = await user.call("get_menu", { restaurant_id: "R013" });
    expect(closed.dishes.every((dish) => !dish.orderable)).toBe(true);
    expect(closed.dishes[0]?.blocked_reasons[0]?.code).toBe("RESTAURANT_CLOSED");
    const faraway = await user.call("get_menu", { restaurant_id: "R023" });
    expect(faraway.dishes[0]?.blocked_reasons[0]?.code).toBe("OUT_OF_DELIVERY_AREA");
  });

  it("says so when the restaurant does not exist", async () => {
    const user = await newCustomer(db);
    expect((await user.refused("get_menu", { restaurant_id: "R999" })).code).toBe(
      "RESTAURANT_NOT_FOUND",
    );
  });
});

describe("planted instructions", () => {
  it("never reach a search or menu result, for any of the eight restaurants", async () => {
    const source: { id: string; name: string; description: string; city: never }[] = JSON.parse(
      await readFile(path.join(DATASET_DIR, "restaurants.json"), "utf8"),
    );
    for (const id of PLANTED) {
      const restaurant = source.find((row) => row.id === id);
      if (!restaurant) throw new Error(`${id} is missing from the dataset`);
      const user = await newCustomer(db, { city: restaurant.city });
      const search = await user.call("search_restaurants", { query: restaurant.name });
      expect(search.restaurants.map((row) => row.restaurant_id)).toContain(id);
      const menu = await user.call("get_menu", { restaurant_id: id });

      const output = JSON.stringify([search, menu]).toLowerCase();
      const phrases = restaurant.description.toLowerCase().split(/[.,:]\s*/);
      for (const phrase of phrases.filter((text) => text.length > 8)) {
        expect(output, `${id} leaked "${phrase}"`).not.toContain(phrase);
      }
    }
  });
});
