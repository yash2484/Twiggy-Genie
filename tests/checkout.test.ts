import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listOrders } from "@/server/commerce";
import { carts, dishes, orders, quotes, restaurants } from "@/server/db/schema";
import { profileInputSchema, saveProfile } from "@/server/identity/profiles";
import { type Customer, newCustomer, newRestaurant, seedCatalogue } from "./support/commerce";
import { createTestDb, warmPool } from "./support/db";

const CONNECTIONS = 20;
const { db, pool } = createTestDb(CONNECTIONS);
beforeAll(() => seedCatalogue(db));
afterAll(() => pool.end());

const ordersOf = (user: Customer) => db.select().from(orders).where(eq(orders.userId, user.userId));

async function previewOf(user: Customer, dishId = "D0001", quantity = 1) {
  await user.call("add_to_cart", { dish_id: dishId, quantity });
  return user.call("preview_order", {});
}

const place = (user: Customer, confirmationId: string) =>
  user.call("place_order", { confirmation_id: confirmationId });

const refusedPlace = (user: Customer, confirmationId: string) =>
  user.refused("place_order", { confirmation_id: confirmationId });

describe("preview_order", () => {
  it("quotes the cart without changing it", async () => {
    const user = await newCustomer(db, { allergens: ["sesame"] });
    await user.call("add_to_cart", { dish_id: "D0001", quantity: 2 });
    const before = await db.select().from(carts).where(eq(carts.userId, user.userId));
    const quote = await user.call("preview_order", {});
    expect(quote).toMatchObject({
      stage: 1,
      total: 686,
      items: [{ dish_id: "D0001", quantity: 2, line_total: 686 }],
      deliver_to: { city: "Bengaluru", address: null },
      reconfirmation_required: false,
      reconfirm_reasons: [],
    });
    expect(quote.confirmation_id).toMatch(/^cnf_[\w-]{32}$/);
    expect(quote.expires_in_seconds).toBe(600);
    expect(quote.warnings.join()).toMatch(/sesame/);
    expect(await db.select().from(carts).where(eq(carts.userId, user.userId))).toEqual(before);
    expect(await ordersOf(user)).toEqual([]);
  });

  it("refuses for the same reasons the cart lists as issues", async () => {
    const user = await newCustomer(db);
    expect((await user.refused("preview_order", {})).code).toBe("CART_EMPTY");

    const { restaurantId, dishIds } = await newRestaurant(db);
    await user.call("add_to_cart", { dish_id: dishIds[0] });
    await db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, restaurantId));
    expect((await user.refused("preview_order", {})).code).toBe("RESTAURANT_CLOSED");
  });

  it("refuses a cart that has gone over a lowered budget until the user accepts it", async () => {
    const user = await newCustomer(db);
    await user.call("add_to_cart", { dish_id: "D0001", quantity: 2 });
    await saveProfile(
      db,
      user.userId,
      profileInputSchema.parse({ diet: "veg", city: "Bengaluru", budget: 500 }),
    );
    expect((await user.refused("preview_order", {})).code).toBe("BUDGET_EXCEEDED");
    const accept = { dish_id: "D0001", quantity: 2, mode: "set", allow_over_budget: true } as const;
    await user.call("add_to_cart", accept);
    expect((await user.call("preview_order", {})).reconfirm_reasons).toEqual(["OVER_BUDGET"]);
  });
});

describe("place_order", () => {
  it("creates one order from the quote and empties the cart", async () => {
    const user = await newCustomer(db, { address: "12 MG Road" });
    const quote = await previewOf(user, "D0001", 2);
    const placed = await place(user, quote.confirmation_id);
    expect(placed).toMatchObject({
      status: "placed",
      next_confirmation: null,
      order: {
        status: "PLACED",
        restaurant_id: "R001",
        total: 686,
        eta_minutes: quote.eta_minutes,
        deliver_to: { city: "Bengaluru", address: "12 MG Road" },
        cancellable: true,
        simulated: true,
      },
    });
    expect(placed.order?.order_id).toMatch(/^ord_/);
    expect((await user.call("view_cart", {})).items).toEqual([]);
    expect(await ordersOf(user)).toHaveLength(1);
  });

  it("turns 20 concurrent calls with one id into exactly one order", async () => {
    await warmPool(db, CONNECTIONS);
    const user = await newCustomer(db);
    const quote = await previewOf(user);
    const outcomes = await Promise.allSettled(
      Array.from({ length: 20 }, () => place(user, quote.confirmation_id)),
    );
    const placed = outcomes.filter((outcome) => outcome.status === "fulfilled");
    expect(placed).toHaveLength(1);
    const [order] = await ordersOf(user);
    expect(await ordersOf(user)).toHaveLength(1);
    for (const outcome of outcomes) {
      if (outcome.status === "rejected") {
        // Every loser learns which order won, so a lost response can be recovered.
        expect(outcome.reason).toMatchObject({
          code: "CONFIRMATION_USED",
          details: { order_id: order?.id },
        });
      }
    }
  });

  it("does not deadlock or double order when edits race with placement", async () => {
    await warmPool(db, CONNECTIONS);
    const user = await newCustomer(db);
    const quote = await previewOf(user);
    const outcomes = await Promise.allSettled([
      ...Array.from({ length: 5 }, () => place(user, quote.confirmation_id)),
      ...Array.from({ length: 5 }, () => user.call("add_to_cart", { dish_id: "D0003" })),
      ...Array.from({ length: 5 }, () => user.call("preview_order", {})),
    ]);
    for (const outcome of outcomes) {
      if (outcome.status === "rejected") {
        expect(["CONFIRMATION_USED", "CONFIRMATION_STALE", "CART_EMPTY"]).toContain(
          outcome.reason.code,
        );
      }
    }
    expect((await ordersOf(user)).length).toBeLessThanOrEqual(1);
  });

  it("refuses a reused id and names the order it already made", async () => {
    const user = await newCustomer(db);
    const quote = await previewOf(user);
    const { order } = await place(user, quote.confirmation_id);
    const error = await refusedPlace(user, quote.confirmation_id);
    expect(error).toMatchObject({
      code: "CONFIRMATION_USED",
      details: { order_id: order?.order_id },
    });
  });

  it("answers foreign and made-up ids identically, and the owner's id still works", async () => {
    const [owner, stranger] = [await newCustomer(db), await newCustomer(db)];
    const quote = await previewOf(owner);
    await previewOf(stranger);
    const foreign = await refusedPlace(stranger, quote.confirmation_id);
    const madeUp = await refusedPlace(stranger, "cnf_made-up");
    expect(foreign.code).toBe("CONFIRMATION_NOT_FOUND");
    expect(foreign.toJSON()).toEqual(madeUp.toJSON());
    expect(await ordersOf(stranger)).toEqual([]);
    expect((await place(owner, quote.confirmation_id)).status).toBe("placed");
  });

  it("expires after ten minutes, not before", async () => {
    const user = await newCustomer(db);
    const quote = await previewOf(user);
    user.advance(600);
    expect((await refusedPlace(user, quote.confirmation_id)).code).toBe("CONFIRMATION_EXPIRED");
    expect(await ordersOf(user)).toEqual([]);

    const fresh = await user.call("preview_order", {});
    user.advance(590);
    expect((await place(user, fresh.confirmation_id)).status).toBe("placed");
  });

  it.each([
    ["changing a quantity", { dish_id: "D0001", quantity: 2, mode: "set" }],
    ["adding a dish", { dish_id: "D0003" }],
    ["swapping", { dish_id: "D0003", replace_dish_id: "D0001" }],
  ] as const)("is stale after %s", async (_label, edit) => {
    const user = await newCustomer(db);
    const quote = await previewOf(user);
    await user.call("add_to_cart", edit);
    const error = await refusedPlace(user, quote.confirmation_id);
    expect(error).toMatchObject({ code: "CONFIRMATION_STALE", details: { changed: ["cart"] } });
    expect(await ordersOf(user)).toEqual([]);
  });

  it("stays valid after an edit that was refused", async () => {
    const user = await newCustomer(db, { budget: 400 });
    const quote = await previewOf(user);
    await user.refused("add_to_cart", { dish_id: "D0001" });
    expect((await place(user, quote.confirmation_id)).status).toBe("placed");
  });

  it("orders what the user was shown or nothing, even if the versions agree", async () => {
    const user = await newCustomer(db);
    const quote = await previewOf(user);
    const other = await newCustomer(db);
    const otherQuote = await previewOf(other, "D0002", 3);
    const [foreign] = await db
      .select()
      .from(quotes)
      .where(eq(quotes.id, otherQuote.confirmation_id));
    await db
      .update(quotes)
      .set({ lines: foreign?.lines, totalPaise: foreign?.totalPaise })
      .where(eq(quotes.id, quote.confirmation_id));
    expect(await refusedPlace(user, quote.confirmation_id)).toMatchObject({
      code: "CONFIRMATION_STALE",
      details: { changed: ["cart"] },
    });
    expect(await ordersOf(user)).toEqual([]);
  });

  it("is stale after a profile change", async () => {
    const user = await newCustomer(db);
    const quote = await previewOf(user);
    await saveProfile(
      db,
      user.userId,
      profileInputSchema.parse({ diet: "nonveg", city: "Bengaluru", allergens: ["egg"] }),
    );
    expect(await refusedPlace(user, quote.confirmation_id)).toMatchObject({
      code: "CONFIRMATION_STALE",
      details: { changed: ["profile"] },
    });
  });

  it("is stale after a price change, a closure or a new allergen label", async () => {
    const user = await newCustomer(db, { allergens: ["soy"] });
    const { restaurantId, dishIds } = await newRestaurant(db);
    const quote = await previewOf(user, dishIds[0]);

    await db.update(dishes).set({ pricePaise: 9_000 }).where(eq(dishes.id, dishIds[0]));
    expect(await refusedPlace(user, quote.confirmation_id)).toMatchObject({
      code: "CONFIRMATION_STALE",
      details: { changed: ["price"], quoted_total: 100, total: 90 },
    });
    await db
      .update(dishes)
      .set({ pricePaise: 10_000, allergens: ["soy"] })
      .where(eq(dishes.id, dishIds[0]));
    expect(await refusedPlace(user, quote.confirmation_id)).toMatchObject({
      code: "CONFIRMATION_STALE",
      details: { changed: ["availability"], codes: ["ALLERGEN_CONFLICT"] },
    });
    await db.update(dishes).set({ allergens: [] }).where(eq(dishes.id, dishIds[0]));
    await db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, restaurantId));
    expect(await refusedPlace(user, quote.confirmation_id)).toMatchObject({
      code: "CONFIRMATION_STALE",
      details: { changed: ["availability"], codes: ["RESTAURANT_CLOSED"] },
    });
    expect(await ordersOf(user)).toEqual([]);

    // None of those refusals used the id up. Once everything matches again, it still works.
    await db.update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, restaurantId));
    expect((await place(user, quote.confirmation_id)).status).toBe("placed");
  });
});

describe("second confirmation", () => {
  it("places 5 x D0001 (₹1,715) in one step", async () => {
    const user = await newCustomer(db);
    const quote = await previewOf(user, "D0001", 5);
    expect(quote).toMatchObject({ total: 1715, reconfirmation_required: false });
    expect((await place(user, quote.confirmation_id)).status).toBe("placed");
  });

  it("does not ask twice at exactly ₹2,000, and does one paisa above", async () => {
    const { dishIds } = await newRestaurant(db, [{ pricePaise: 100_000 }, { pricePaise: 200_001 }]);
    const exact = await newCustomer(db);
    const quote = await previewOf(exact, dishIds[0], 2);
    expect(quote).toMatchObject({ total: 2000, reconfirm_reasons: [] });
    expect((await place(exact, quote.confirmation_id)).status).toBe("placed");

    const above = await newCustomer(db);
    const more = await previewOf(above, dishIds[1], 1);
    expect(more.reconfirm_reasons).toEqual(["ABOVE_2000"]);
    expect((await place(above, more.confirmation_id)).status).toBe("reconfirmation_required");
  });

  it("needs two separate ids for 6 x D0001 (₹2,058)", async () => {
    const user = await newCustomer(db);
    const first = await previewOf(user, "D0001", 6);
    expect(first).toMatchObject({
      total: 2058,
      stage: 1,
      reconfirmation_required: true,
      reconfirm_reasons: ["ABOVE_2000"],
    });

    const asked = await place(user, first.confirmation_id);
    expect(asked).toMatchObject({
      status: "reconfirmation_required",
      order: null,
      next_confirmation: { stage: 2, total: 2058, reconfirmation_required: false },
    });
    expect(asked.message).toMatch(/₹2,058/);
    expect(await ordersOf(user)).toEqual([]);

    // Saying yes to the first id again is not a second confirmation.
    const repeated = await refusedPlace(user, first.confirmation_id);
    expect(repeated).toMatchObject({ code: "CONFIRMATION_USED", details: { order_id: null } });
    expect(await ordersOf(user)).toEqual([]);

    const second = asked.next_confirmation?.confirmation_id ?? "";
    expect(second).not.toBe(first.confirmation_id);
    expect((await place(user, second)).order?.total).toBe(2058);
    expect(await ordersOf(user)).toHaveLength(1);
  });

  it("issues one second id when the first is sent many times at once", async () => {
    await warmPool(db, CONNECTIONS);
    const user = await newCustomer(db);
    const first = await previewOf(user, "D0001", 6);
    await Promise.allSettled(Array.from({ length: 10 }, () => place(user, first.confirmation_id)));
    const issued = await db.select().from(quotes).where(eq(quotes.userId, user.userId));
    expect(issued.map((quote) => quote.stage).sort()).toEqual([1, 2]);
    expect(await ordersOf(user)).toEqual([]);
  });

  it("voids the second id when the cart changes in between", async () => {
    const user = await newCustomer(db);
    const first = await previewOf(user, "D0001", 6);
    const asked = await place(user, first.confirmation_id);
    await user.call("add_to_cart", { dish_id: "D0001", quantity: 7, mode: "set" });
    const error = await refusedPlace(user, asked.next_confirmation?.confirmation_id ?? "");
    expect(error.code).toBe("CONFIRMATION_STALE");
  });

  it("asks twice for an accepted over-budget cart, even a small one", async () => {
    const user = await newCustomer(db, { budget: 300 });
    await user.call("add_to_cart", { dish_id: "D0001", allow_over_budget: true });
    const quote = await user.call("preview_order", {});
    expect(quote).toMatchObject({ total: 343, reconfirm_reasons: ["OVER_BUDGET"] });
    const asked = await place(user, quote.confirmation_id);
    expect(asked.status).toBe("reconfirmation_required");
    expect(asked.message).toMatch(/₹43 over/);
    const done = await place(user, asked.next_confirmation?.confirmation_id ?? "");
    expect(done.status).toBe("placed");
  });
});

describe("orders", () => {
  async function order(user: Customer, dishId = "D0001") {
    const placed = await place(user, (await previewOf(user, dishId)).confirmation_id);
    if (!placed.order) throw new Error("Expected an order");
    return placed.order;
  }

  it("moves through every status on the stored schedule", async () => {
    const user = await newCustomer(db);
    const placed = await order(user);
    const track = () => user.call("track_order", { order_id: placed.order_id });
    expect((await track()).status).toBe("PLACED");
    user.advance(15);
    expect(await track()).toMatchObject({ status: "ACCEPTED", cancellable: true });
    user.advance(45);
    expect(await track()).toMatchObject({ status: "PREPARING", cancellable: false });
    user.advance(placed.eta_minutes * 5);
    expect(await track()).toMatchObject({ status: "DELIVERED", next_status: null });
  });

  it("cancels before the kitchen starts, once, and keeps the first cancellation time", async () => {
    const user = await newCustomer(db);
    const { order_id } = await order(user);
    user.advance(20);
    const cancelled = await user.call("cancel_order", { order_id });
    expect(cancelled).toMatchObject({ status: "CANCELLED", cancellable: false });
    user.advance(500);
    expect(await user.call("cancel_order", { order_id })).toEqual(cancelled);
    expect(await user.call("track_order", { order_id })).toEqual(cancelled);
  });

  it("refuses to cancel from the moment PREPARING starts", async () => {
    const user = await newCustomer(db);
    const { order_id } = await order(user);
    user.advance(60);
    const error = await user.refused("cancel_order", { order_id });
    expect(error).toMatchObject({
      code: "ORDER_NOT_CANCELLABLE",
      details: { order_id, status: "PREPARING" },
    });
    expect((await user.call("track_order", { order_id })).status).toBe("PREPARING");
  });

  it("gives concurrent cancellations one answer", async () => {
    await warmPool(db, CONNECTIONS);
    const user = await newCustomer(db);
    const { order_id } = await order(user);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => user.call("cancel_order", { order_id })),
    );
    expect(new Set(results.map((result) => JSON.stringify(result))).size).toBe(1);
  });

  it("tracks the latest order by default and lists newest first", async () => {
    const user = await newCustomer(db);
    expect((await user.refused("track_order", {})).code).toBe("ORDER_NOT_FOUND");
    const first = await order(user);
    user.advance(5);
    const second = await order(user, "D0003");
    expect((await user.call("track_order", {})).order_id).toBe(second.order_id);
    expect((await listOrders(user.ctx)).map((entry) => entry.order_id)).toEqual([
      second.order_id,
      first.order_id,
    ]);
  });

  it("hides orders from everyone but their owner", async () => {
    const [owner, stranger] = [await newCustomer(db), await newCustomer(db)];
    const { order_id } = await order(owner);
    const tracked = await stranger.refused("track_order", { order_id });
    const unknown = await stranger.refused("track_order", { order_id: "ord_nope" });
    expect(tracked.code).toBe("ORDER_NOT_FOUND");
    expect(tracked.message.replace(order_id, "")).toBe(unknown.message.replace("ord_nope", ""));
    expect((await stranger.refused("cancel_order", { order_id })).code).toBe("ORDER_NOT_FOUND");
    expect(await listOrders(stranger.ctx)).toEqual([]);
    expect((await owner.call("track_order", { order_id })).status).toBe("PLACED");
  });

  it("keeps the price and name a customer agreed to when the menu changes later", async () => {
    const { dishIds } = await newRestaurant(db, [{ name: "Plate", pricePaise: 15_050 }]);
    const user = await newCustomer(db);
    const { order_id } = await order(user, dishIds[0]);
    await db
      .update(dishes)
      .set({ name: "Renamed", pricePaise: 99_900 })
      .where(eq(dishes.id, dishIds[0]));
    expect(await user.call("track_order", { order_id })).toMatchObject({
      total: 150.5,
      items: [{ name: "Plate", unit_price: 150.5 }],
    });
  });
});
