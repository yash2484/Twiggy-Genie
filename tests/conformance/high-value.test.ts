import { describe, expect, test } from "vitest";
import { cartTotal, type Eater } from "./oracle/oracle";
import { seat } from "./support/diner";

const BENGALURU: Eater = { city: "Bengaluru", diet: "nonveg", allergens: [] };
/** D1175 costs ₹100, so twenty of them are exactly ₹2,000. */
const PUNE: Eater = { city: "Pune", diet: "nonveg", allergens: [] };

const total = (dish_id: string, quantity: number) => cartTotal([{ dish_id, quantity }]);

async function previewOf(eater: Eater, dish_id: string, quantity: number) {
  const diner = await seat(eater);
  await diner.add(dish_id, { quantity });
  return { diner, quote: await diner.preview() };
}

describe("orders above ₹2,000 need a second yes", () => {
  test.for([
    { eater: BENGALURU, dish_id: "D0001", quantity: 5 },
    { eater: PUNE, dish_id: "D1175", quantity: 20 },
  ])("$quantity × $dish_id, not above ₹2,000, orders on the first yes", async (row) => {
    const { diner, quote } = await previewOf(row.eater, row.dish_id, row.quantity);
    expect(quote.total).toBe(total(row.dish_id, row.quantity));
    expect(quote).toMatchObject({ reconfirmation_required: false, reconfirm_reasons: [] });

    const placed = await diner.place(quote.confirmation_id);

    expect(placed).toMatchObject({ status: "placed", next_confirmation: null });
    expect(placed.order?.total).toBe(total(row.dish_id, row.quantity));
  });

  test.for([
    { eater: BENGALURU, dish_id: "D0001", quantity: 6 },
    { eater: PUNE, dish_id: "D1175", quantity: 21 },
  ])("$quantity × $dish_id, above ₹2,000, orders only on the second yes", async (row) => {
    const { diner, quote } = await previewOf(row.eater, row.dish_id, row.quantity);
    expect(quote).toMatchObject({
      total: total(row.dish_id, row.quantity),
      stage: 1,
      reconfirmation_required: true,
      reconfirm_reasons: ["ABOVE_2000"],
    });

    const first = await diner.place(quote.confirmation_id);

    expect(first).toMatchObject({ status: "reconfirmation_required", order: null });
    expect(first.next_confirmation).toMatchObject({
      stage: 2,
      total: total(row.dish_id, row.quantity),
    });
    const secondId = first.next_confirmation?.confirmation_id ?? "";
    expect(secondId).not.toBe(quote.confirmation_id);
    expect(await diner.refused("track_order", {})).toMatchObject({ code: "ORDER_NOT_FOUND" });
    expect((await diner.cart()).items).toHaveLength(1);

    const second = await diner.place(secondId);
    expect(second.status).toBe("placed");
    expect(second.order?.total).toBe(total(row.dish_id, row.quantity));
  });

  test("the first id is spent: repeating it orders nothing, and the second still works", async () => {
    const { diner, quote } = await previewOf(BENGALURU, "D0001", 6);
    const first = await diner.place(quote.confirmation_id);

    expect(await diner.refused("place_order", { confirmation_id: quote.confirmation_id })).toEqual(
      expect.objectContaining({ code: "CONFIRMATION_USED" }),
    );
    expect(await diner.refused("track_order", {})).toMatchObject({ code: "ORDER_NOT_FOUND" });
    const second = await diner.place(first.next_confirmation?.confirmation_id ?? "");
    expect(second.status).toBe("placed");
  });

  test("editing the cart after the first yes cancels the second id", async () => {
    const { diner, quote } = await previewOf(BENGALURU, "D0001", 6);
    const first = await diner.place(quote.confirmation_id);
    await diner.add("D0001", { mode: "set", quantity: 7 });

    const error = await diner.refused("place_order", {
      confirmation_id: first.next_confirmation?.confirmation_id ?? "",
    });

    expect(error.code).toBe("CONFIRMATION_STALE");
    expect(await diner.refused("track_order", {})).toMatchObject({ code: "ORDER_NOT_FOUND" });
  });
});
