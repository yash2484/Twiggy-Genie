import { describe, expect, test } from "vitest";
import type { Order } from "@/contract/tools";
import type { Eater } from "./oracle/oracle";
import { type Diner, seat } from "./support/diner";

const EATER: Eater = { city: "Bengaluru", diet: "nonveg", allergens: [] };
const SCHEDULE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

async function ordering(dish_id = "D0001") {
  const diner = await seat(EATER);
  await diner.add(dish_id);
  return { diner, order: await diner.order() };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Milliseconds after placing at which a status is scheduled, by the server's own clock. */
function scheduledAfter(order: Order, status: string): number {
  const step = order.timeline.find((entry) => entry.status === status);
  if (!step) throw new Error(`The timeline has no ${status} step`);
  return Date.parse(step.at) - Date.parse(order.placed_at);
}

async function waitToLeavePlaced(diner: Diner, order_id: string, withinMs: number) {
  const deadline = Date.now() + withinMs;
  let order = await diner.call("track_order", { order_id });
  while (order.status === "PLACED" && Date.now() < deadline) {
    await sleep(2_000);
    order = await diner.call("track_order", { order_id });
  }
  return order;
}

describe("an order", () => {
  test("is PLACED, cancellable and marked simulated right after ordering", async () => {
    const { order } = await ordering();

    expect(order).toMatchObject({
      status: "PLACED",
      next_status: "ACCEPTED",
      cancellable: true,
      simulated: true,
      restaurant_id: "R001",
      total: 343,
      items: [{ dish_id: "D0001", quantity: 1 }],
      deliver_to: { city: "Bengaluru", address: null },
    });
  });

  test("has a timeline in order, with only the first step reached", async () => {
    const { order } = await ordering();
    const times = order.timeline.map((step) => Date.parse(step.at));

    expect(order.timeline.map((step) => step.status)).toEqual(SCHEDULE);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(order.timeline[0]?.at).toBe(order.placed_at);
    expect(order.timeline.map((step) => step.reached)).toEqual([true, false, false, false, false]);
  });

  test("is scheduled to be ACCEPTED within about 20 seconds", async () => {
    const { order } = await ordering();

    expect(scheduledAfter(order, "ACCEPTED")).toBeGreaterThan(0);
    expect(scheduledAfter(order, "ACCEPTED")).toBeLessThanOrEqual(25_000);
    expect(order.next_status_in_seconds).toBeLessThanOrEqual(25);
  });

  test("keeps the delivery estimate that was quoted", async () => {
    const diner = await seat(EATER);
    await diner.add("D0001");
    const quote = await diner.preview();

    const placed = await diner.place(quote.confirmation_id);

    expect(placed.order?.eta_minutes).toBe(quote.eta_minutes);
  });

  test("empties the cart", async () => {
    const { diner } = await ordering();

    expect((await diner.cart()).items).toEqual([]);
  });

  test("is the one track_order follows when no id is given, while it is the latest", async () => {
    const { diner, order: first } = await ordering();
    await diner.add("D0005");
    const second = await diner.order();

    expect(second.order_id).not.toBe(first.order_id);
    expect((await diner.call("track_order", {})).order_id).toBe(second.order_id);
    expect((await diner.call("track_order", { order_id: first.order_id })).order_id).toBe(
      first.order_id,
    );
  });

  test("that does not exist is ORDER_NOT_FOUND to track and to cancel", async () => {
    const diner = await seat(EATER);

    expect(await diner.refused("track_order", {})).toMatchObject({ code: "ORDER_NOT_FOUND" });
    expect(await diner.refused("track_order", { order_id: "nope" })).toMatchObject({
      code: "ORDER_NOT_FOUND",
    });
    expect(await diner.refused("cancel_order", { order_id: "nope" })).toMatchObject({
      code: "ORDER_NOT_FOUND",
    });
  });

  test("can be cancelled straight away", async () => {
    const { diner, order } = await ordering();

    const cancelled = await diner.call("cancel_order", { order_id: order.order_id });
    const tracked = await diner.call("track_order", { order_id: order.order_id });

    for (const view of [cancelled, tracked]) {
      expect(view).toMatchObject({
        status: "CANCELLED",
        cancellable: false,
        next_status: null,
        next_status_in_seconds: null,
      });
    }
  });

  test("comes to no harm from being cancelled twice", async () => {
    const { diner, order } = await ordering();
    await diner.call("cancel_order", { order_id: order.order_id });

    const again = await diner.attempt("cancel_order", { order_id: order.order_id });

    if (again.ok) expect(again.data.status).toBe("CANCELLED");
    else expect(again.error.code).toBe("ORDER_NOT_CANCELLABLE");
    expect((await diner.call("track_order", {})).status).toBe("CANCELLED");
  });
});

describe("the delivery simulator", () => {
  test("accepts an order within about 20 seconds, and leaves a cancelled one cancelled", {
    tags: ["slow"],
    timeout: 90_000,
  }, async () => {
    const { diner, order: dropped } = await ordering();
    await diner.call("cancel_order", { order_id: dropped.order_id });
    await diner.add("D0001");
    const kept = await diner.order();

    const accepted = await waitToLeavePlaced(diner, kept.order_id, 30_000);

    expect(["ACCEPTED", "PREPARING"]).toContain(accepted.status);
    expect(accepted.cancellable).toBe(accepted.status === "ACCEPTED");
    expect(accepted.timeline.find((step) => step.status === "ACCEPTED")?.reached).toBe(true);
    const stillDropped = await diner.call("track_order", { order_id: dropped.order_id });
    expect(stillDropped.status).toBe("CANCELLED");
  });

  test("refuses to cancel once the kitchen is preparing", {
    tags: ["slow"],
    timeout: 240_000,
  }, async ({ skip }) => {
    const { diner, order } = await ordering();
    const wait = scheduledAfter(order, "PREPARING");
    skip(wait > 180_000, `PREPARING is ${wait / 1000}s away, too long to wait`);

    await sleep(wait + 3_000);

    const tracked = await diner.call("track_order", { order_id: order.order_id });
    expect(["PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]).toContain(tracked.status);
    expect(tracked.cancellable).toBe(false);
    expect(await diner.refused("cancel_order", { order_id: order.order_id })).toMatchObject({
      code: "ORDER_NOT_CANCELLABLE",
    });
    expect((await diner.call("track_order", {})).status).not.toBe("CANCELLED");
  });
});
