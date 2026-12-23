import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { carts, dishes, restaurants } from "@/server/db/schema";
import { profileInputSchema, saveProfile } from "@/server/identity/profiles";
import { type Customer, newCustomer, newRestaurant, seedCatalogue } from "./support/commerce";
import { createTestDb, warmPool } from "./support/db";

const CONNECTIONS = 20;
const { db, pool } = createTestDb(CONNECTIONS);
beforeAll(() => seedCatalogue(db));
afterAll(() => pool.end());

const cartRow = async (user: Customer) =>
  (await db.select().from(carts).where(eq(carts.userId, user.userId)))[0];

/** Everything a refusal must leave alone, including the version that keeps a quote valid. */
async function expectUntouchedBy(user: Customer, attempt: () => Promise<unknown>) {
  const [row, view] = [await cartRow(user), await user.call("view_cart", {})];
  await attempt();
  expect(await cartRow(user)).toEqual(row);
  expect(await user.call("view_cart", {})).toEqual(view);
}

const quantities = (cart: { items: { dish_id: string; quantity: number }[] }) =>
  Object.fromEntries(cart.items.map((item) => [item.dish_id, item.quantity]));

describe("add_to_cart edits", () => {
  it("adds, increases, sets and removes, with totals in rupees", async () => {
    const user = await newCustomer(db);
    const first = await user.call("add_to_cart", { dish_id: "D0001" });
    expect(first).toMatchObject({
      restaurant: { restaurant_id: "R001" },
      items: [{ dish_id: "D0001", quantity: 1, unit_price: 343, line_total: 343 }],
      total: 343,
      issues: [],
    });
    expect((await user.call("add_to_cart", { dish_id: "d0001", quantity: 2 })).total).toBe(1029);
    const two = await user.call("add_to_cart", { dish_id: "D0001", quantity: 2, mode: "set" });
    expect(two.total).toBe(686);
    expect(two.change).toBe("Changed Mysore Masala Dosa from 3 to 2.");

    const empty = await user.call("add_to_cart", { dish_id: "D0001", quantity: 0, mode: "set" });
    expect(empty).toMatchObject({ restaurant: null, items: [], total: 0, eta_minutes: null });
    expect(empty.change).toMatch(/^Removed Mysore Masala Dosa/);
  });

  it("uses the slowest dish for the cart's delivery time", async () => {
    const { dishIds } = await newRestaurant(db, [{ prepMinutes: 10 }, { prepMinutes: 25 }]);
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: dishIds[0] });
    const cart = await user.call("add_to_cart", { dish_id: dishIds[1] ?? "" });
    expect(cart.eta_minutes).toBe(25 + (cart.restaurant?.travel_minutes ?? 0));
  });

  it("refuses unknown dishes, dishes not in the cart and unclear removals", async () => {
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: "D0001" });
    await expectUntouchedBy(user, async () => {
      const codes = [
        await user.refused("add_to_cart", { dish_id: "D9999" }),
        await user.refused("add_to_cart", { dish_id: "D0003", quantity: 0, mode: "set" }),
        await user.refused("add_to_cart", { dish_id: "D0003", replace_dish_id: "D0004" }),
        await user.refused("add_to_cart", { dish_id: "D0001", quantity: 0 }),
        await user.refused("add_to_cart", { dish_id: "D0001", max_total: 0.001 }),
      ].map((error) => error.code);
      expect(codes).toEqual([
        "DISH_NOT_FOUND",
        "DISH_NOT_IN_CART",
        "DISH_NOT_IN_CART",
        "INVALID_INPUT",
        "INVALID_INPUT",
      ]);
    });
  });

  it("caps one dish at 50", async () => {
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: "D0001", quantity: 50 });
    await expectUntouchedBy(user, async () => {
      const error = await user.refused("add_to_cart", { dish_id: "D0001" });
      expect(error).toMatchObject({ code: "QUANTITY_LIMIT", details: { limit: 50, in_cart: 50 } });
    });
  });

  it("loses no update when the same user adds concurrently", async () => {
    await warmPool(db, CONNECTIONS);
    const user = await newCustomer(db);
    await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        user.call("add_to_cart", { dish_id: index % 2 ? "D0001" : "D0003" }),
      ),
    );
    expect(quantities(await user.call("view_cart", {}))).toEqual({ D0001: 10, D0003: 10 });
    expect((await cartRow(user))?.version).toBe(20);
  });

  it("keeps carts of different users apart", async () => {
    const [a, b] = [await newCustomer(db), await newCustomer(db)];
    await a.call("add_to_cart", { dish_id: "D0001", quantity: 3 });
    expect((await b.call("view_cart", {})).items).toEqual([]);
    await b.call("add_to_cart", { dish_id: "D0003" });
    expect(quantities(await a.call("view_cart", {}))).toEqual({ D0001: 3 });
  });
});

describe("add_to_cart safety", () => {
  it("refuses diet and allergen conflicts and leaves the cart as it was", async () => {
    const user = await newCustomer(db, { diet: "jain", allergens: ["tree nuts"] });
    const { dishIds } = await newRestaurant(db, [
      { name: "Peanut Chikki", allergens: ["peanut"] },
      { name: "Rogan Josh", vegType: "nonveg", jainFriendly: false },
      { name: "Rava Upma", allergens: ["gluten", "tree_nut"] },
    ]);
    // Jain friendly and contains peanut, which this user can eat.
    await user.call("add_to_cart", { dish_id: dishIds[0] });
    await expectUntouchedBy(user, async () => {
      const diet = await user.refused("add_to_cart", { dish_id: dishIds[1] ?? "" });
      expect(diet).toMatchObject({ code: "DIET_CONFLICT", details: { diet: "jain" } });
      const allergen = await user.refused("add_to_cart", { dish_id: dishIds[2] ?? "" });
      expect(allergen).toMatchObject({
        code: "ALLERGEN_CONFLICT",
        details: { allergens: ["tree_nut"], dish_name: "Rava Upma" },
      });
    });
  });

  it("refuses a Jain dish with peanut and a Fish Fry for matching allergies", async () => {
    const { dishIds } = await newRestaurant(db, [
      { name: "Peanut Chikki", allergens: ["peanut"] },
      { name: "Fish Fry", vegType: "nonveg", jainFriendly: false, inferredAllergens: ["fish"] },
    ]);
    const jain = await newCustomer(db, { diet: "jain", allergens: ["peanut"] });
    expect((await jain.refused("add_to_cart", { dish_id: dishIds[0] })).code).toBe(
      "ALLERGEN_CONFLICT",
    );
    const fish = await newCustomer(db, { allergens: ["fish"] });
    expect((await fish.refused("add_to_cart", { dish_id: dishIds[1] ?? "" })).code).toBe(
      "ALLERGEN_CONFLICT",
    );
  });

  it("has no flag that lifts a diet or allergen conflict", async () => {
    const user = await newCustomer(db, { allergens: ["tree_nut"], budget: 10 });
    const error = await user.refused("add_to_cart", {
      dish_id: "D0003",
      allow_over_budget: true,
      replace_cart: true,
    });
    expect(error.code).toBe("ALLERGEN_CONFLICT");
  });

  it("refuses closed restaurants and other cities", async () => {
    const user = await newCustomer(db);
    // Dishes come in blocks of 25, so D0301 is at R013 (closed) and D0551 at R023 (Pune).
    expect((await user.refused("add_to_cart", { dish_id: "D0301" })).code).toBe(
      "RESTAURANT_CLOSED",
    );
    expect((await user.refused("add_to_cart", { dish_id: "D0551" })).code).toBe(
      "OUT_OF_DELIVERY_AREA",
    );
  });
});

describe("one restaurant per cart", () => {
  it("refuses a second restaurant unless replace_cart is set", async () => {
    const user = await newCustomer(db, { budget: 5000 });
    const other = await newRestaurant(db);
    await user.call("add_to_cart", { dish_id: "D0001", max_total: 400 });
    await expectUntouchedBy(user, async () => {
      const error = await user.refused("add_to_cart", { dish_id: other.dishIds[0] });
      expect(error).toMatchObject({
        code: "DIFFERENT_RESTAURANT",
        details: { cart_restaurant_id: "R001", requested_restaurant_id: other.restaurantId },
      });
    });

    const replaced = await user.call("add_to_cart", {
      dish_id: other.dishIds[0],
      replace_cart: true,
    });
    expect(quantities(replaced)).toEqual({ [other.dishIds[0]]: 1 });
    // The ₹400 limit belonged to the cart that was emptied.
    expect(replaced.budget).toMatchObject({ limit: 5000, source: "profile" });
  });

  it("says that the other dishes went too when a swap also replaces the cart", async () => {
    const user = await newCustomer(db);
    const other = await newRestaurant(db);
    await user.call("add_to_cart", { dish_id: "D0001" });
    await user.call("add_to_cart", { dish_id: "D0003" });
    const swap = { dish_id: other.dishIds[0], replace_dish_id: "D0001" };
    expect((await user.refused("add_to_cart", swap)).code).toBe("DIFFERENT_RESTAURANT");
    const cart = await user.call("add_to_cart", { ...swap, replace_cart: true });
    expect(quantities(cart)).toEqual({ [other.dishIds[0]]: 1 });
    expect(cart.change).toBe("Cleared the Chaat Hub 1 cart, then added 1 x Test Plate 0.");
  });

  it("ignores replace_cart when the dish is from the same restaurant", async () => {
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: "D0001" });
    const cart = await user.call("add_to_cart", { dish_id: "D0003", replace_cart: true });
    expect(quantities(cart)).toEqual({ D0001: 1, D0003: 1 });
  });
});

describe("swaps", () => {
  it("removes the old dish and adds the new one in one step", async () => {
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: "D0001", quantity: 2 });
    const cart = await user.call("add_to_cart", {
      dish_id: "D0003",
      quantity: 2,
      replace_dish_id: "D0001",
    });
    expect(quantities(cart)).toEqual({ D0003: 2 });
    expect(cart.change).toBe("Swapped 2 x Mysore Masala Dosa for 2 x Rava Upma.");
  });

  it("keeps the whole cart when the new dish is refused", async () => {
    const user = await newCustomer(db, { allergens: ["tree_nut"], budget: 1000 });
    await user.call("add_to_cart", { dish_id: "D0001", quantity: 2 });
    await expectUntouchedBy(user, async () => {
      const unsafe = { dish_id: "D0003", replace_dish_id: "D0001" };
      expect((await user.refused("add_to_cart", unsafe)).code).toBe("ALLERGEN_CONFLICT");
      const pricey = { dish_id: "D0002", quantity: 9, replace_dish_id: "D0001" };
      expect((await user.refused("add_to_cart", pricey)).code).toBe("BUDGET_EXCEEDED");
    });
  });

  it("can swap the only dish for one from another restaurant, keeping the stated limit", async () => {
    const other = await newRestaurant(db);
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: "D0001", max_total: 400 });
    const cart = await user.call("add_to_cart", {
      dish_id: other.dishIds[0],
      replace_dish_id: "D0001",
    });
    expect(cart.restaurant?.restaurant_id).toBe(other.restaurantId);
    expect(cart.budget).toMatchObject({ limit: 400, source: "request" });
  });
});

describe("budget", () => {
  it("refuses an edit over the profile budget and explains it in numbers", async () => {
    const user = await newCustomer(db, { budget: 1000 });
    await user.call("add_to_cart", { dish_id: "D0001", quantity: 2 });
    await expectUntouchedBy(user, async () => {
      const error = await user.refused("add_to_cart", { dish_id: "D0001" });
      expect(error).toMatchObject({
        code: "BUDGET_EXCEEDED",
        details: { limit: 1000, total: 1029, over_by: 29, limit_source: "profile" },
      });
    });
  });

  it("goes over only with allow_over_budget, and remembers that for this cart", async () => {
    const user = await newCustomer(db, { budget: 300 });
    const cart = await user.call("add_to_cart", { dish_id: "D0001", allow_over_budget: true });
    expect(cart.budget).toEqual({
      limit: 300,
      source: "profile",
      over_by: 43,
      over_budget_accepted: true,
    });
    expect(cart.issues).toEqual([]);

    const empty = await user.call("add_to_cart", { dish_id: "D0001", quantity: 0, mode: "set" });
    expect(empty.budget.over_budget_accepted).toBe(false);
    expect((await user.refused("add_to_cart", { dish_id: "D0001" })).code).toBe("BUDGET_EXCEEDED");
  });

  it("does not store an acceptance that was not needed", async () => {
    const user = await newCustomer(db, { budget: 1000 });
    const cart = await user.call("add_to_cart", { dish_id: "D0001", allow_over_budget: true });
    expect(cart.budget.over_budget_accepted).toBe(false);
  });

  it("applies max_total when it is tighter, and lets a later one replace it", async () => {
    const user = await newCustomer(db, { budget: 1000 });
    await user.call("add_to_cart", { dish_id: "D0001", max_total: 400 });
    await expectUntouchedBy(user, async () => {
      const error = await user.refused("add_to_cart", { dish_id: "D0001" });
      expect(error.details).toMatchObject({ limit: 400, total: 686, limit_source: "request" });
      // A refused edit must not store its own limit either.
      const tighter = { dish_id: "D0001", max_total: 500 };
      expect((await user.refused("add_to_cart", tighter)).details.limit).toBe(500);
    });
    const raised = await user.call("add_to_cart", { dish_id: "D0001", max_total: 700 });
    expect(raised.budget).toMatchObject({ limit: 700, source: "request", over_by: 0 });
    const loose = { dish_id: "D0001", max_total: 5000 };
    expect((await user.refused("add_to_cart", loose)).details).toMatchObject({
      limit: 1000,
      limit_source: "profile",
    });
  });

  it("asks again when a new limit is stated after an earlier acceptance", async () => {
    const user = await newCustomer(db, { budget: 300 });
    await user.call("add_to_cart", { dish_id: "D0001", allow_over_budget: true });
    const error = await user.refused("add_to_cart", { dish_id: "D0001", max_total: 200 });
    expect(error.details).toMatchObject({ limit: 200, over_by: 486 });
  });

  it("asks again after the budget itself is changed", async () => {
    const customer = await newCustomer(db, { budget: 500 });
    await customer.call("add_to_cart", {
      dish_id: "D0001",
      quantity: 2,
      allow_over_budget: true,
    });
    const save = (budget: number) =>
      saveProfile(
        db,
        customer.userId,
        profileInputSchema.parse({ diet: "nonveg", city: "Bengaluru", budget }),
      );
    await save(500);
    await customer.call("add_to_cart", { dish_id: "D0001" });
    await save(400);
    const refused = await customer.refused("add_to_cart", { dish_id: "D0001" });
    expect(refused.code).toBe("BUDGET_EXCEEDED");
    expect((await customer.refused("preview_order", {})).code).toBe("BUDGET_EXCEEDED");
  });

  it("always allows reducing and removing, even over the limit", async () => {
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: "D0001", quantity: 5 });
    await user.call("add_to_cart", { dish_id: "D0003" });
    await saveProfile(
      db,
      user.userId,
      profileInputSchema.parse({
        diet: "nonveg",
        city: "Bengaluru",
        budget: 400,
        allergens: ["tree_nut"],
      }),
    );
    const over = await user.call("view_cart", {});
    expect(over.issues.map((issue) => issue.code)).toEqual([
      "ALLERGEN_CONFLICT",
      "BUDGET_EXCEEDED",
    ]);

    const fewer = await user.call("add_to_cart", { dish_id: "D0001", quantity: 2, mode: "set" });
    expect(fewer.budget.over_by).toBeGreaterThan(0);
    const less = { dish_id: "D0003", quantity: 0, mode: "set" } as const;
    expect(quantities(await user.call("add_to_cart", less))).toEqual({ D0001: 2 });
    const one = await user.call("add_to_cart", { dish_id: "D0001", quantity: 1, mode: "set" });
    expect(one.issues).toEqual([]);
  });
});

describe("a limit for one dish (max_price)", () => {
  /** A brownie over ₹150, a kulfi at exactly ₹150 and a jalebi well under it. */
  async function sweets() {
    const { dishIds } = await newRestaurant(db, [
      { name: "Chocolate Brownie", pricePaise: 18_400 },
      { name: "Kulfi", pricePaise: 15_000 },
      { name: "Jalebi", pricePaise: 9_000 },
    ]);
    const [brownie, kulfi = "", jalebi = ""] = dishIds;
    return { brownie, kulfi, jalebi };
  }

  it("refuses a new dish that costs more, and says by how much", async () => {
    const { brownie, jalebi } = await sweets();
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: jalebi });
    await expectUntouchedBy(user, async () => {
      const error = await user.refused("add_to_cart", { dish_id: brownie, max_price: 150 });
      expect(error.message).toBe(
        "Chocolate Brownie is ₹184, which is ₹34 over the ₹150 limit for a dish. Choose another, or agree to go over it.",
      );
      expect(error).toMatchObject({
        code: "BUDGET_EXCEEDED",
        details: { total: 184, limit: 150, over_by: 34, limit_source: "dish" },
      });
    });
  });

  it("allows a price equal to the limit, and does not remember the limit", async () => {
    const { brownie, kulfi } = await sweets();
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: kulfi, max_price: 150 });
    const cart = await user.call("add_to_cart", { dish_id: brownie });
    expect(quantities(cart)).toEqual({ [kulfi]: 1, [brownie]: 1 });
    expect(cart.budget).toMatchObject({ limit: null, source: null });
  });

  it("goes over with allow_over_budget, which says nothing about the total", async () => {
    const { brownie } = await sweets();
    const user = await newCustomer(db, { budget: 500 });
    const edit = { dish_id: brownie, max_price: 150, allow_over_budget: true };
    const cart = await user.call("add_to_cart", edit);
    expect(quantities(cart)).toEqual({ [brownie]: 1 });
    expect(cart.budget.over_budget_accepted).toBe(false);
    const more = await user.refused("add_to_cart", { dish_id: brownie, quantity: 2 });
    expect(more.details).toMatchObject({ limit: 500, limit_source: "profile" });
  });

  it("does not check a dish that is already on the cart", async () => {
    const { brownie } = await sweets();
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: brownie });
    const edit = { dish_id: brownie, max_price: 150 };
    expect(quantities(await user.call("add_to_cart", edit))).toEqual({ [brownie]: 2 });
    const one = await user.call("add_to_cart", { ...edit, quantity: 1, mode: "set" });
    expect(quantities(one)).toEqual({ [brownie]: 1 });
    const none = await user.call("add_to_cart", { ...edit, quantity: 0, mode: "set" });
    expect(none.items).toEqual([]);
  });

  it("checks the new dish of a swap, and keeps the old one", async () => {
    const { brownie, jalebi } = await sweets();
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: jalebi });
    await expectUntouchedBy(user, async () => {
      const swap = { dish_id: brownie, replace_dish_id: jalebi, max_price: 150 };
      expect((await user.refused("add_to_cart", swap)).details.limit_source).toBe("dish");
    });
  });

  it("asks once, about the total, when a dish breaks both limits", async () => {
    const { brownie } = await sweets();
    const user = await newCustomer(db, { budget: 100 });
    const edit = { dish_id: brownie, max_price: 150 };
    await expectUntouchedBy(user, async () => {
      const error = await user.refused("add_to_cart", edit);
      expect(error.details).toMatchObject({ limit: 100, total: 184, limit_source: "profile" });
    });
    const cart = await user.call("add_to_cart", { ...edit, allow_over_budget: true });
    expect(cart.budget.over_budget_accepted).toBe(true);
  });

  it("still asks about a dish after a yes to the total", async () => {
    const { brownie, jalebi } = await sweets();
    const user = await newCustomer(db, { budget: 50 });
    await user.call("add_to_cart", { dish_id: jalebi, allow_over_budget: true });
    const error = await user.refused("add_to_cart", { dish_id: brownie, max_price: 150 });
    expect(error.details.limit_source).toBe("dish");
  });

  it("ignores the yes when the ticket has changed since it was asked", async () => {
    const { brownie, jalebi } = await sweets();
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: jalebi });
    await user.call("add_to_cart", { dish_id: jalebi });
    const edit = { dish_id: brownie, max_price: 150, allow_over_budget: true };
    await expectUntouchedBy(user, async () => {
      const stale = user.call("add_to_cart", edit, { cartVersion: 1 });
      await expect(stale).rejects.toMatchObject({ details: { limit_source: "dish" } });
    });
    const cart = await user.call("add_to_cart", edit, { cartVersion: 2 });
    expect(quantities(cart)).toEqual({ [jalebi]: 2, [brownie]: 1 });
  });

  it("comes after the food rules and the one-restaurant rule", async () => {
    const [here, there] = [await sweets(), await sweets()];
    const { dishIds } = await newRestaurant(db, [{ pricePaise: 50_000, allergens: ["peanut"] }]);
    const user = await newCustomer(db, { allergens: ["peanut"] });
    await user.call("add_to_cart", { dish_id: here.jalebi });
    const unsafe = await user.refused("add_to_cart", { dish_id: dishIds[0], max_price: 150 });
    expect(unsafe.code).toBe("ALLERGEN_CONFLICT");
    const elsewhere = { dish_id: there.brownie, max_price: 150 };
    expect((await user.refused("add_to_cart", elsewhere)).code).toBe("DIFFERENT_RESTAURANT");
  });

  it("refuses a limit that is not a usable amount", async () => {
    const { brownie } = await sweets();
    const user = await newCustomer(db);
    await expectUntouchedBy(user, async () => {
      for (const max_price of [0.001, 1_000_001]) {
        const error = await user.refused("add_to_cart", { dish_id: brownie, max_price });
        expect(error).toMatchObject({ code: "INVALID_INPUT", details: { max_price } });
      }
    });
  });
});

describe("view_cart", () => {
  it("reports what would stop a preview, using live prices and opening state", async () => {
    const { restaurantId, dishIds } = await newRestaurant(db);
    const user = await newCustomer(db, { allergens: ["mustard"] });
    expect((await user.call("view_cart", {})).issues).toMatchObject([{ code: "CART_EMPTY" }]);

    const cart = await user.call("add_to_cart", { dish_id: dishIds[0] });
    expect(cart.warnings.join()).toMatch(/mustard/);
    await db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, restaurantId));
    await db.update(dishes).set({ pricePaise: 12_345 }).where(eq(dishes.id, dishIds[0]));
    const later = await user.call("view_cart", {});
    expect(later.total).toBe(123.45);
    expect(later.issues).toMatchObject([{ code: "RESTAURANT_CLOSED", dish_id: null }]);

    // The dish can no longer be ordered, but it can still be taken out.
    const removal = { dish_id: dishIds[0], quantity: 0, mode: "set" } as const;
    expect((await user.call("add_to_cart", removal)).items).toEqual([]);
  });

  it("shows an inferred allergen on the cart line", async () => {
    const { dishIds } = await newRestaurant(db, [
      { name: "Fish Fry", vegType: "nonveg", inferredAllergens: ["fish"] },
    ]);
    const user = await newCustomer(db);
    const cart = await user.call("add_to_cart", { dish_id: dishIds[0] });
    expect(cart.items[0]?.allergens).toEqual(["fish"]);
  });
});
