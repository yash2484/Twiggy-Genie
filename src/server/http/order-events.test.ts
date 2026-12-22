import { describe, expect, it } from "vitest";
import type { Order, OrderStatus } from "@/contract/tools";
import { orderEvents } from "./order-events";

const order = (status: OrderStatus, seconds: number | null) =>
  ({ status, next_status_in_seconds: seconds }) as Order;

async function statusesOf(stream: ReadableStream<Uint8Array>): Promise<string[]> {
  const body = await new Response(stream).text();
  return [...body.matchAll(/^data: (.*)$/gm)].map(([, json]) => JSON.parse(json ?? "").status);
}

describe("orderEvents", () => {
  it("sends each status once and ends when the order is finished", async () => {
    const reads = [
      order("ACCEPTED", 0),
      order("ACCEPTED", 0),
      order("OUT_FOR_DELIVERY", 0),
      order("DELIVERED", null),
    ];
    const read = async () => reads.shift() as Order;
    const stream = orderEvents(order("PLACED", 0), read, new AbortController().signal, {
      lifetimeMs: 60_000,
      recheckMs: 1,
    });
    expect(await statusesOf(stream)).toEqual([
      "PLACED",
      "ACCEPTED",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
  });

  it("stops reading when the browser leaves", async () => {
    const leaving = new AbortController();
    let reads = 0;
    const read = async () => {
      reads += 1;
      return order("PLACED", 60);
    };
    const stream = orderEvents(order("PLACED", 60), read, leaving.signal, {
      lifetimeMs: 60_000,
      recheckMs: 50,
    });
    setTimeout(() => leaving.abort(), 10);
    expect(await statusesOf(stream)).toEqual(["PLACED"]);
    expect(reads).toBe(0);
  });

  it("ends when its time is up, so the browser can reconnect", async () => {
    const stream = orderEvents(
      order("PLACED", 60),
      async () => order("PLACED", 60),
      new AbortController().signal,
      { lifetimeMs: 0 },
    );
    expect(await statusesOf(stream)).toEqual(["PLACED"]);
  });
});
