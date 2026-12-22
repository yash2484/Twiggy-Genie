import { describe, expect, test } from "vitest";
import { cartEta, cartTotal, dish, type Eater } from "./oracle/oracle";
import { seat } from "./support/diner";

const EATER: Eater = { city: "Bengaluru", diet: "nonveg", allergens: [] };

/** Dish id and quantity of each line, the part of a cart that edits change. */
const lines = (cart: { items: { dish_id: string; quantity: number }[] }) =>
  cart.items.map(({ dish_id, quantity }) => ({ dish_id, quantity })).sort(byDish);
const byDish = (a: { dish_id: string }, b: { dish_id: string }) =>
  a.dish_id.localeCompare(b.dish_id);

describe("the cart", () => {
  test("starts empty with a total of 0", async () => {
    const diner = await seat(EATER);

    expect(await diner.cart()).toMatchObject({ items: [], total: 0, eta_minutes: null });
  });

  test("add increases the quantity and set makes it exact", async () => {
    const diner = await seat(EATER);

    await diner.add("D0001");
    expect(lines(await diner.add("D0001"))).toEqual([{ dish_id: "D0001", quantity: 2 }]);
    expect(lines(await diner.add("D0001", { mode: "set", quantity: 2 }))).toEqual([
      { dish_id: "D0001", quantity: 2 },
    ]);
    expect(lines(await diner.add("D0001", { mode: "set", quantity: 1 }))).toEqual([
      { dish_id: "D0001", quantity: 1 },
    ]);
  });

  test("totals the lines with no hidden fees, and waits for the slowest dish", async () => {
    const diner = await seat(EATER);
    const wanted = [
      { dish_id: "D0001", quantity: 2 },
      { dish_id: "D0005", quantity: 1 },
    ];

    await diner.add("D0001", { quantity: 2 });
    await diner.add("D0005");
    const cart = await diner.cart();

    expect(lines(cart)).toEqual(wanted);
    expect(cart.total).toBe(cartTotal(wanted));
    expect(cart.eta_minutes).toBe(cartEta(EATER.city, wanted));
    expect(cart.restaurant?.restaurant_id).toBe("R001");
    expect(cart.issues).toEqual([]);
    for (const item of cart.items) {
      const row = dish(item.dish_id);
      expect(item).toMatchObject({
        name: row.name,
        unit_price: row.price,
        line_total: row.price * item.quantity,
        veg_type: row.veg_type,
        spice_level: row.spice_level,
      });
    }
  });

  test("set quantity 0 removes a dish, and an emptied cart can move restaurants", async () => {
    const diner = await seat(EATER);
    await diner.add("D0001");

    const emptied = await diner.add("D0001", { mode: "set", quantity: 0 });
    const moved = await diner.add("D0159");

    expect(emptied).toMatchObject({ items: [], total: 0 });
    expect(lines(moved)).toEqual([{ dish_id: "D0159", quantity: 1 }]);
  });

  test("a swap replaces the old dish in one step", async () => {
    const diner = await seat(EATER);
    await diner.add("D0005");

    const cart = await diner.add("D0001", { replace_dish_id: "D0005" });

    expect(lines(cart)).toEqual([{ dish_id: "D0001", quantity: 1 }]);
  });

  test("swapping out a dish that is not there is DISH_NOT_IN_CART and changes nothing", async () => {
    const diner = await seat(EATER);
    await diner.add("D0005");
    const before = await diner.cart();

    expect(await diner.refusedAdd("D0001", { replace_dish_id: "D0002" })).toMatchObject({
      code: "DISH_NOT_IN_CART",
    });
    expect(await diner.cart()).toEqual(before);
  });

  test("a second restaurant is DIFFERENT_RESTAURANT unless replace_cart is set", async () => {
    const diner = await seat(EATER);
    await diner.add("D0001");
    const before = await diner.cart();

    expect(await diner.refusedAdd("D0159")).toMatchObject({ code: "DIFFERENT_RESTAURANT" });
    expect(await diner.cart()).toEqual(before);
    expect(lines(await diner.add("D0159", { replace_cart: true }))).toEqual([
      { dish_id: "D0159", quantity: 1 },
    ]);
  });

  test("a dish from another city is OUT_OF_DELIVERY_AREA", async () => {
    const diner = await seat(EATER);

    expect(await diner.refusedAdd("D1175")).toMatchObject({ code: "OUT_OF_DELIVERY_AREA" });
    expect((await diner.cart()).items).toEqual([]);
  });

  test("an unknown dish is DISH_NOT_FOUND", async () => {
    const diner = await seat(EATER);

    expect(await diner.refusedAdd("D9999")).toMatchObject({ code: "DISH_NOT_FOUND" });
  });

  test("one dish cannot pass 50 by adding more", async () => {
    const diner = await seat(EATER);
    await diner.add("D0001", { quantity: 50 });
    const before = await diner.cart();

    const error = await diner.refusedAdd("D0001");

    expect(["QUANTITY_LIMIT", "INVALID_INPUT"]).toContain(error.code);
    expect(await diner.cart()).toEqual(before);
  });
});
