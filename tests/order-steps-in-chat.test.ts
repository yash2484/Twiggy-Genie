import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownOrders } from "@/app/(app)/own-orders";
import { hear, orderLines, ordersForChat } from "@/components/genie/order-lines";
import type { Order } from "@/contract/tools";
import { closeTurn, latestConversation, openTurn } from "@/server/agent/store";
import { messages, orders } from "@/server/db/schema";
import { type Customer, newCustomer, newRestaurant } from "./support/commerce";
import { createTestDb } from "./support/db";
import { setTestEnvironment } from "./support/http";

setTestEnvironment();
const { db, pool } = createTestDb();
let dishId: string;
beforeAll(async () => {
  dishId = (await newRestaurant(db)).dishIds[0];
});
afterAll(() => pool.end());

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000);

/** Placed from the ticket, `seconds` ago. The restaurant accepts after 15 seconds. */
async function order(user: Customer, seconds: number): Promise<Order> {
  user.advance(-seconds);
  await user.call("add_to_cart", { dish_id: dishId });
  const { confirmation_id } = await user.call("preview_order", {});
  const placed = await user.call("place_order", { confirmation_id });
  user.advance(seconds);
  if (!placed.order) throw new Error("Expected an order");
  return placed.order;
}

/** A question and its answer, stored as a real turn stores them, then moved back in time. */
async function talk(user: Customer, conversationId: string, seconds: number, reported?: Order) {
  const [asked, answered] = [randomUUID(), randomUUID()];
  const turn = await openTurn(db, user.userId, {
    conversation_id: conversationId,
    message: { id: asked, text: "hi" },
    reply_to: null,
  });
  await closeTurn(db, turn, {
    id: answered,
    parts: [
      { type: "text", text: "Hello." },
      ...(reported ? [{ type: "data-order" as const, data: { order_id: reported.order_id } }] : []),
    ],
    modelText: "Hello.",
    question: null,
  });
  const store = (id: string, at: Date) =>
    db
      .update(messages)
      .set({ createdAt: at })
      .where(and(eq(messages.conversationId, conversationId), eq(messages.id, id)));
  await store(asked, ago(seconds));
  await store(answered, ago(seconds - 1));
  return { asked, answered };
}

/** What the Genie page reads from the server, and what it makes of it. */
async function openPage(user: Customer) {
  const [chat, all] = await Promise.all([
    latestConversation(db, user.userId),
    ownOrders(user.userId),
  ]);
  const shown = chat?.messages ?? [];
  const relevant = ordersForChat(all, shown);
  return {
    orders: relevant,
    lines: orderLines({
      messages: shown,
      orders: relevant,
      heard: hear(null, relevant, shown),
      writing: false,
    }),
  };
}

describe("order steps in a stored chat", () => {
  it("sit between the messages, by the times in the database", async () => {
    const user = await newCustomer(db);
    const chat = randomUUID();
    const first = await talk(user, chat, 40);
    const placed = await order(user, 30);
    const second = await talk(user, chat, 20);

    const { lines } = await openPage(user);
    expect(lines.map(({ status, after }) => [status, after])).toEqual([
      ["PLACED", first.answered],
      ["ACCEPTED", second.answered],
    ]);
    expect(lines[0]).toMatchObject({ restaurant: placed.restaurant_name, total: placed.total });
  });

  it("do not repeat that an order was placed when the stored reply says so", async () => {
    const user = await newCustomer(db);
    const placed = await order(user, 30);
    const { answered } = await talk(user, randomUUID(), 31, placed);
    const { lines } = await openPage(user);
    expect(lines.map(({ status, after }) => [status, after])).toEqual([["ACCEPTED", answered]]);
  });

  it("leave out an order that was over before the chat began", async () => {
    const user = await newCustomer(db);
    const old = await order(user, 7200);
    await talk(user, randomUUID(), 40);
    expect((await ownOrders(user.userId)).map(({ order_id }) => order_id)).toEqual([old.order_id]);
    expect(await openPage(user)).toEqual({ orders: [], lines: [] });
  });

  it("never include somebody else's order", async () => {
    const [mine, theirs] = [await newCustomer(db), await newCustomer(db)];
    await talk(mine, randomUUID(), 60);
    await talk(theirs, randomUUID(), 60);
    const placed = await order(theirs, 30);

    expect(await openPage(mine)).toEqual({ orders: [], lines: [] });
    // Not even when a message of mine names it.
    await talk(mine, randomUUID(), 5, placed);
    expect(await openPage(mine)).toEqual({ orders: [], lines: [] });
    expect((await openPage(theirs)).orders.map(({ order_id }) => order_id)).toEqual([
      placed.order_id,
    ]);
    expect(await db.select().from(orders).where(eq(orders.userId, mine.userId))).toEqual([]);
  });
});
