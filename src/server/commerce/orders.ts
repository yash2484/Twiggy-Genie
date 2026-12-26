import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, gte, isNull, type SQL } from "drizzle-orm";
import { CommerceError } from "@/contract/errors";
import type { Order, ToolArgs } from "@/contract/tools";
import { paiseToRupees } from "@/domain/money";
import type { DbExecutor } from "../db/client";
import { orders, type QuotedLine, quotes, restaurants } from "../db/schema";
import type { CommerceContext } from "./context";
import { orderProgress } from "./schedule";

type OrderRow = typeof orders.$inferSelect;

const LISTED_ORDERS = 50;

/** Hex, so an id survives being read out or retyped. */
export const newOrderId = () => `ord_${randomBytes(12).toString("hex")}`;

export function toOrderItem(line: QuotedLine) {
  return {
    dish_id: line.dishId,
    name: line.name,
    quantity: line.quantity,
    unit_price: paiseToRupees(line.unitPricePaise),
    line_total: paiseToRupees(line.lineTotalPaise),
    veg_type: line.vegType,
    allergens: line.allergens,
  };
}

export function toOrder(row: OrderRow, restaurantName: string, now: Date): Order {
  return {
    order_id: row.id,
    ...orderProgress(row, now),
    restaurant_id: row.restaurantId,
    restaurant_name: restaurantName,
    items: row.lines.map((line) => ({
      ...toOrderItem(line),
      ...(line.friend && { for: line.friend.name }),
    })),
    total: paiseToRupees(row.totalPaise),
    deliver_to: { city: row.deliveryCity, address: row.deliveryAddress },
    placed_at: row.placedAt.toISOString(),
    eta_minutes: row.etaMinutes,
    simulated: true,
  };
}

/** Always scoped to the caller, so another user's order looks the same as one that never was. */
function ownOrders(db: DbExecutor, userId: string, which?: SQL) {
  return db
    .select({ order: orders, restaurantName: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(and(eq(orders.userId, userId), which))
    .orderBy(desc(orders.placedAt), desc(orders.id));
}

export async function listOrders(ctx: CommerceContext): Promise<Order[]> {
  const rows = await ownOrders(ctx.db, ctx.userId).limit(LISTED_ORDERS);
  const now = ctx.now();
  return rows.map(({ order, restaurantName }) => toOrder(order, restaurantName, now));
}

/**
 * The user's latest order since they were shown this quote, if any. One still on its way comes before
 * a cancelled one, however old. Not only an order of the quote
 * itself: they may have changed the ticket first, and a large order carries the id of a second quote.
 */
export async function orderSinceQuote(
  ctx: CommerceContext,
  quoteId: string,
): Promise<Order | null> {
  const asked = ctx.db
    .select({ at: quotes.createdAt })
    .from(quotes)
    .where(and(eq(quotes.id, quoteId), eq(quotes.userId, ctx.userId)));
  const since = await ownOrders(ctx.db, ctx.userId, gte(orders.placedAt, asked)).limit(
    LISTED_ORDERS,
  );
  const row = since.find(({ order }) => order.cancelledAt === null) ?? since[0];
  return row ? toOrder(row.order, row.restaurantName, ctx.now()) : null;
}

export async function trackOrder(
  ctx: CommerceContext,
  args: ToolArgs<"track_order">,
): Promise<Order> {
  const which = args.order_id ? eq(orders.id, args.order_id) : undefined;
  const [row] = await ownOrders(ctx.db, ctx.userId, which).limit(1);
  if (!row) {
    throw args.order_id
      ? new CommerceError("ORDER_NOT_FOUND", `You have no order with id ${args.order_id}.`, {
          order_id: args.order_id,
        })
      : new CommerceError("ORDER_NOT_FOUND", "You have not placed any orders yet.");
  }
  return toOrder(row.order, row.restaurantName, ctx.now());
}

export async function cancelOrder(
  ctx: CommerceContext,
  args: ToolArgs<"cancel_order">,
): Promise<Order> {
  const now = ctx.now();
  // The check and the write are one statement, so two cancellations cannot both succeed and
  // `cancelled_at` can never be later than the start of preparation.
  const cancelled = await ctx.db
    .update(orders)
    .set({ cancelledAt: now })
    .where(
      and(
        eq(orders.id, args.order_id),
        eq(orders.userId, ctx.userId),
        isNull(orders.cancelledAt),
        gt(orders.preparingAt, now),
      ),
    )
    .returning({ id: orders.id });

  const order = await trackOrder(ctx, args);
  if (cancelled.length > 0 || order.status === "CANCELLED") return order;
  throw new CommerceError(
    "ORDER_NOT_CANCELLABLE",
    order.status === "DELIVERED"
      ? "This order has already been delivered."
      : "The kitchen has already started on this order, so it can no longer be cancelled.",
    { order_id: order.order_id, status: order.status },
  );
}
