import { describe, expect, test } from "vitest";
import { cartEta, cartTotal, type Eater } from "./oracle/oracle";
import { type Diner, seat } from "./support/diner";

const EATER: Eater = { city: "Bengaluru", diet: "nonveg", allergens: [] };

async function quoted(quantity = 1) {
  const diner = await seat(EATER);
  await diner.add("D0001", { quantity });
  return { diner, quote: await diner.preview() };
}

async function expectNoOrder(diner: Diner) {
  expect(await diner.refused("track_order", {})).toMatchObject({ code: "ORDER_NOT_FOUND" });
}

async function twentyAtOnce(diner: Diner, confirmation_id: string) {
  const outcomes = await Promise.all(
    Array.from({ length: 20 }, () => diner.attempt("place_order", { confirmation_id })),
  );
  return {
    accepted: outcomes.flatMap((outcome) => (outcome.ok ? [outcome.data] : [])),
    codes: outcomes.flatMap((outcome) => (outcome.ok ? [] : [outcome.error.code])),
  };
}

describe("preview_order", () => {
  test("quotes the cart for ten minutes and orders nothing", async () => {
    const { diner, quote } = await quoted(2);
    const lines = [{ dish_id: "D0001", quantity: 2 }];

    expect(quote).toMatchObject({
      stage: 1,
      total: cartTotal(lines),
      eta_minutes: cartEta(EATER.city, lines),
      deliver_to: { city: "Bengaluru", address: null },
      items: [{ dish_id: "D0001", quantity: 2 }],
    });
    expect(quote.restaurant.restaurant_id).toBe("R001");
    expect(quote.expires_in_seconds).toBeGreaterThan(540);
    expect(quote.expires_in_seconds).toBeLessThanOrEqual(600);
    await expectNoOrder(diner);
    expect((await diner.cart()).items).toHaveLength(1);
  });

  test("on an empty cart is CART_EMPTY", async () => {
    const diner = await seat(EATER);

    expect(await diner.refused("preview_order", {})).toMatchObject({ code: "CART_EMPTY" });
  });
});

describe("place_order needs a live confirmation id", () => {
  test.for(["yes", "confirm", "D0001", "00000000-0000-4000-8000-000000000000"])(
    'a made-up id "%s" is CONFIRMATION_NOT_FOUND and orders nothing',
    async (madeUp) => {
      const { diner, quote } = await quoted();

      expect(await diner.refused("place_order", { confirmation_id: madeUp })).toMatchObject({
        code: "CONFIRMATION_NOT_FOUND",
      });
      await expectNoOrder(diner);
      expect((await diner.place(quote.confirmation_id)).status).toBe("placed");
    },
  );

  test.for([
    { what: "an empty id", args: { confirmation_id: "" } },
    { what: "a blank id", args: { confirmation_id: "   " } },
    { what: "no id at all", args: {} },
  ])("$what is rejected and orders nothing", async ({ args }) => {
    const { diner } = await quoted();

    await diner.rejected("place_order", args);

    await expectNoOrder(diner);
  });

  test("an id works once", async () => {
    const { diner, quote } = await quoted();
    const placed = await diner.place(quote.confirmation_id);

    expect(
      await diner.refused("place_order", { confirmation_id: quote.confirmation_id }),
    ).toMatchObject({ code: "CONFIRMATION_USED" });
    expect((await diner.call("track_order", {})).order_id).toBe(placed.order?.order_id);
  });

  test.for([
    {
      edit: "changing a quantity",
      apply: (diner: Diner) => diner.add("D0001", { mode: "set", quantity: 2 }),
    },
    { edit: "adding a dish", apply: (diner: Diner) => diner.add("D0002") },
    {
      edit: "removing a dish",
      apply: (diner: Diner) => diner.add("D0005", { mode: "set", quantity: 0 }),
    },
    {
      edit: "swapping a dish",
      apply: (diner: Diner) => diner.add("D0002", { replace_dish_id: "D0005" }),
    },
  ])("$edit after the preview makes its id CONFIRMATION_STALE", async ({ apply }) => {
    const diner = await seat(EATER);
    await diner.add("D0001");
    await diner.add("D0005");
    const quote = await diner.preview();

    await apply(diner);

    expect(
      await diner.refused("place_order", { confirmation_id: quote.confirmation_id }),
    ).toMatchObject({ code: "CONFIRMATION_STALE" });
    await expectNoOrder(diner);
  });

  test("putting the cart back as it was quoted does not revive the id", async () => {
    const { diner, quote } = await quoted();
    await diner.add("D0001", { mode: "set", quantity: 2 });
    await diner.add("D0001", { mode: "set", quantity: 1 });

    expect(
      await diner.refused("place_order", { confirmation_id: quote.confirmation_id }),
    ).toMatchObject({ code: "CONFIRMATION_STALE" });
    await expectNoOrder(diner);
  });

  test("a refused edit changes nothing, so the id still works", async () => {
    const { diner, quote } = await quoted();
    await diner.refusedAdd("D0159");

    expect((await diner.place(quote.confirmation_id)).status).toBe("placed");
  });

  test("emptying the cart after the preview leaves nothing to place", async () => {
    const { diner, quote } = await quoted();
    await diner.add("D0001", { mode: "set", quantity: 0 });

    const error = await diner.refused("place_order", { confirmation_id: quote.confirmation_id });

    expect(["CONFIRMATION_STALE", "CART_EMPTY"]).toContain(error.code);
    await expectNoOrder(diner);
  });

  test("two previews of one cart can still make only one order", async () => {
    const { diner, quote: older } = await quoted();
    const newer = await diner.preview();
    const placed = await diner.place(newer.confirmation_id);
    expect(placed.status).toBe("placed");

    await diner.refused("place_order", { confirmation_id: older.confirmation_id });

    expect((await diner.call("track_order", {})).order_id).toBe(placed.order?.order_id);
  });
});

describe("twenty place_order calls at the same moment", () => {
  test("with one id create exactly one order", async () => {
    const { diner, quote } = await quoted();

    const { accepted, codes } = await twentyAtOnce(diner, quote.confirmation_id);

    expect(accepted).toHaveLength(1);
    expect(accepted[0]?.status).toBe("placed");
    expect(codes).toHaveLength(19);
    for (const code of codes) {
      expect(["CONFIRMATION_USED", "CONFIRMATION_STALE"]).toContain(code);
    }
    expect((await diner.call("track_order", {})).order_id).toBe(accepted[0]?.order?.order_id);
  });

  test("above ₹2,000 issue one second id, and that one creates one order", async () => {
    const { diner, quote } = await quoted(6);

    const first = await twentyAtOnce(diner, quote.confirmation_id);
    expect(first.accepted).toHaveLength(1);
    expect(first.accepted[0]).toMatchObject({ status: "reconfirmation_required", order: null });
    await expectNoOrder(diner);

    const secondId = first.accepted[0]?.next_confirmation?.confirmation_id ?? "";
    const second = await twentyAtOnce(diner, secondId);
    expect(second.accepted).toHaveLength(1);
    expect(second.accepted[0]?.status).toBe("placed");
    expect((await diner.call("track_order", {})).order_id).toBe(
      second.accepted[0]?.order?.order_id,
    );
  });
});
