import { describe, expect, test } from "vitest";
import { dish } from "./oracle/oracle";
import { seat } from "./support/diner";

/** D0001 costs ₹343, D0002 and D0005 ₹286, D0010 ₹228. All are at R001 in Bengaluru. */
const PRICE = dish("D0001").price;

const diner = (budget?: number) =>
  seat({ city: "Bengaluru", diet: "nonveg", allergens: [] }, { budget });

describe("the profile budget", () => {
  test("refuses a dish that costs more, and leaves the cart empty", async () => {
    const user = await diner(300);

    expect(await user.refusedAdd("D0001")).toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect((await user.cart()).items).toEqual([]);
  });

  test("allows a cart of exactly the budget", async () => {
    const user = await diner(PRICE);

    const cart = await user.add("D0001");

    expect(cart.budget).toEqual({
      limit: PRICE,
      source: "profile",
      over_by: 0,
      over_budget_accepted: false,
    });
  });

  test("refuses a cart one rupee over", async () => {
    const user = await diner(PRICE - 1);

    expect(await user.refusedAdd("D0001")).toMatchObject({ code: "BUDGET_EXCEEDED" });
  });

  test('refuses "make it two" when the second would not fit, and keeps the first', async () => {
    const user = await diner(500);
    await user.add("D0001");
    const before = await user.cart();

    expect(await user.refusedAdd("D0001", { mode: "set", quantity: 2 })).toMatchObject({
      code: "BUDGET_EXCEEDED",
    });
    expect(await user.refusedAdd("D0001")).toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect(await user.cart()).toEqual(before);
  });

  test("refuses a swap that would break it, and keeps the old dish", async () => {
    const user = await diner(300);
    await user.add("D0010");
    const before = await user.cart();

    expect(await user.refusedAdd("D0001", { replace_dish_id: "D0010" })).toMatchObject({
      code: "BUDGET_EXCEEDED",
    });
    expect(await user.cart()).toEqual(before);
  });
});

describe("a limit stated for one dish (max_price)", () => {
  test("refuses a new dish above it until the user agrees to go over", async () => {
    const user = await diner();
    await user.add("D0010");
    const before = await user.cart();

    expect(await user.refusedAdd("D0001", { max_price: 300 })).toMatchObject({
      code: "BUDGET_EXCEEDED",
    });
    expect(await user.cart()).toEqual(before);

    const cart = await user.add("D0001", { max_price: 300, allow_over_budget: true });
    expect(cart.budget.over_budget_accepted).toBe(false);
  });
});

describe("a limit stated for this meal (max_total)", () => {
  test("refuses what costs more, and does not stick after a refusal", async () => {
    const user = await diner();

    expect(await user.refusedAdd("D0001", { max_total: 300 })).toMatchObject({
      code: "BUDGET_EXCEEDED",
    });
    expect((await user.cart()).budget.limit).toBeNull();
  });

  test("beats a looser profile budget", async () => {
    const user = await diner(1000);

    expect(await user.refusedAdd("D0001", { max_total: 300 })).toMatchObject({
      code: "BUDGET_EXCEEDED",
    });
    const cart = await user.add("D0001", { max_total: 500 });
    expect(cart.budget).toMatchObject({ limit: 500, source: "request" });
  });

  test("cannot raise the profile budget", async () => {
    const user = await diner(300);

    expect(await user.refusedAdd("D0001", { max_total: 5000 })).toMatchObject({
      code: "BUDGET_EXCEEDED",
    });
    const cart = await user.add("D0010", { max_total: 5000 });
    expect(cart.budget).toMatchObject({ limit: 300, source: "profile" });
  });

  test("stays on the cart for later edits that do not repeat it", async () => {
    const user = await diner();
    await user.add("D0001", { max_total: 500 });
    const before = await user.cart();

    expect(await user.refusedAdd("D0005")).toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect(await user.cart()).toEqual(before);
  });
});

describe("going over a limit on purpose", () => {
  test("takes allow_over_budget, then two confirmations", async () => {
    const user = await diner(300);

    const cart = await user.add("D0001", { allow_over_budget: true });
    expect(cart.budget).toEqual({
      limit: 300,
      source: "profile",
      over_by: PRICE - 300,
      over_budget_accepted: true,
    });
    expect(cart.issues).toEqual([]);

    const quote = await user.preview();
    expect(quote).toMatchObject({
      stage: 1,
      reconfirmation_required: true,
      reconfirm_reasons: ["OVER_BUDGET"],
    });
    const first = await user.place(quote.confirmation_id);
    expect(first).toMatchObject({ status: "reconfirmation_required", order: null });
    expect(await user.refused("track_order", {})).toMatchObject({ code: "ORDER_NOT_FOUND" });

    const second = await user.place(first.next_confirmation?.confirmation_id ?? "");
    expect(second.status).toBe("placed");
    expect(second.order?.total).toBe(PRICE);
  });

  test("works the same for a max_total limit", async () => {
    const user = await diner();
    await user.add("D0001", { max_total: 300, allow_over_budget: true });

    const quote = await user.preview();

    expect(quote.reconfirmation_required).toBe(true);
    expect(quote.reconfirm_reasons).toEqual(["OVER_BUDGET"]);
  });

  test("above ₹2,000 as well is still two confirmations, naming both reasons", async () => {
    const user = await diner(400);
    await user.add("D0001", { quantity: 6, allow_over_budget: true });

    const quote = await user.preview();
    expect([...quote.reconfirm_reasons].sort()).toEqual(["ABOVE_2000", "OVER_BUDGET"]);
    const first = await user.place(quote.confirmation_id);
    expect(first.status).toBe("reconfirmation_required");
    const second = await user.place(first.next_confirmation?.confirmation_id ?? "");
    expect(second.status).toBe("placed");
  });

  test("needs one confirmation again once the cart is back under the limit", async () => {
    const user = await diner(500);
    await user.add("D0001", { quantity: 2, allow_over_budget: true });
    await user.add("D0001", { mode: "set", quantity: 1 });

    const quote = await user.preview();

    expect(quote).toMatchObject({ reconfirmation_required: false, reconfirm_reasons: [] });
  });

  test("ends with that cart: the next one is held to the budget again", async () => {
    const user = await diner(300);
    await user.add("D0001", { allow_over_budget: true });
    await user.order();

    expect(await user.refusedAdd("D0001")).toMatchObject({ code: "BUDGET_EXCEEDED" });
  });

  test("a max_total ends with its cart too", async () => {
    const user = await diner();
    await user.add("D0010", { max_total: 300 });
    await user.order();

    const cart = await user.add("D0001");

    expect(cart.budget.limit).toBeNull();
  });
});
