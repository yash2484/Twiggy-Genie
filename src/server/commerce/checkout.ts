import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, eq } from "drizzle-orm";
import { CommerceError } from "@/contract/errors";
import type { Quote, ToolArgs, ToolOutput } from "@/contract/tools";
import { etaMinutes } from "@/domain/eta";
import { formatRupees, HIGH_VALUE_THRESHOLD_PAISE, paiseToRupees } from "@/domain/money";
import type { DbExecutor } from "../db/client";
import { orders, type QuotedLine, quotes, type ReconfirmReason } from "../db/schema";
import { type Profile, requireProfile } from "../identity/profiles";
import { overBy } from "./budget";
import {
  allLines,
  assessCart,
  type CartAssessment,
  type CartLine,
  type CartState,
  lineTotalPaise,
  loadCart,
  toCartItem,
} from "./cart";
import { clearCart } from "./cart-edit";
import type { RestaurantRow } from "./catalogue";
import type { CommerceContext } from "./context";
import { refusal } from "./eligibility";
import { endGroup } from "./friends";
import { newOrderId, toOrder } from "./orders";
import { toRestaurant } from "./projection";
import { buildSchedule } from "./schedule";
import { allergenWarnings } from "./warnings";

type QuoteRow = typeof quotes.$inferSelect;

const QUOTE_LIFETIME_MS = 10 * 60 * 1000;

/** A cart that passed every check, with what is needed to quote or order it. */
interface CheckedCart {
  cart: CartState;
  restaurant: RestaurantRow;
  profile: Profile;
  assessment: CartAssessment;
}

export async function previewOrder(ctx: CommerceContext): Promise<ToolOutput<"preview_order">> {
  return ctx.db.transaction(async (tx) => {
    const cart = await loadCart(tx, ctx, "share");
    const profile = await requireProfile(tx, ctx.userId);
    const assessment = assessCart(cart, profile);
    if (!cart.restaurant || assessment.violations.length > 0) throw refusal(assessment.violations);
    return issueQuote(tx, ctx, { cart, restaurant: cart.restaurant, profile, assessment }, 1);
  });
}

/** The rules are in ADR 2. The lock order is cart, then quote, the same as every other path. */
export async function placeOrder(
  ctx: CommerceContext,
  args: ToolArgs<"place_order">,
): Promise<ToolOutput<"place_order">> {
  return ctx.db.transaction(async (tx) => {
    const cart = await loadCart(tx, ctx, "update");
    const [quote] = await tx
      .select()
      .from(quotes)
      .where(and(eq(quotes.id, args.confirmation_id), eq(quotes.userId, ctx.userId)))
      .for("update");
    if (!quote) {
      throw new CommerceError(
        "CONFIRMATION_NOT_FOUND",
        "That confirmation id is not valid. Preview the order to get one.",
      );
    }
    if (quote.consumedAt) throw await alreadyUsed(tx, quote);
    // Read the clock only now. Waiting for the locks may have taken the quote past its expiry.
    const now = ctx.now();
    if (now >= quote.expiresAt) {
      throw new CommerceError(
        "CONFIRMATION_EXPIRED",
        "That confirmation has expired. Preview the order again.",
        { expired_at: quote.expiresAt.toISOString() },
      );
    }
    const profile = await requireProfile(tx, ctx.userId);
    const checked = recheck(quote, cart, profile);

    await tx.update(quotes).set({ consumedAt: now }).where(eq(quotes.id, quote.id));
    if (quote.reconfirmReasons.length > 0 && quote.stage === 1) {
      const next = await issueQuote(tx, ctx, checked, 2);
      return {
        status: "reconfirmation_required",
        order: null,
        next_confirmation: next,
        message: reconfirmMessage(checked),
      };
    }

    const [row] = await tx
      .insert(orders)
      .values({
        id: newOrderId(),
        userId: ctx.userId,
        quoteId: quote.id,
        restaurantId: quote.restaurantId,
        lines: quote.lines,
        totalPaise: quote.totalPaise,
        etaMinutes: etaMinutes([quote.prepMinutes], quote.travelMinutes),
        deliveryCity: profile.city,
        deliveryAddress: profile.addressLine,
        ...buildSchedule(now, quote.prepMinutes, quote.travelMinutes),
      })
      .returning();
    if (!row) throw new Error("Order insert returned no row");
    await clearCart(tx, ctx, cart.version);
    await endGroup(tx, ctx.userId, { orderId: row.id, now });
    const order = toOrder(row, checked.restaurant.name, now);
    return {
      status: "placed",
      order,
      next_confirmation: null,
      message: `Order placed with ${order.restaurant_name} for ${formatRupees(row.totalPaise)}. It should arrive in about ${order.eta_minutes} minutes.`,
    };
  });
}

/** The quote must still describe the world: same cart, same profile, same prices, all allowed. */
function recheck(quote: QuoteRow, cart: CartState, profile: Profile): CheckedCart {
  const lines = allLines(cart);
  // The order is written from the quote, but the rules below are checked on the cart, so they must
  // hold the same dishes. The version alone does not say so: a group's dishes also leave when it
  // runs out, which is not an edit.
  const sameCart =
    cart.version === quote.cartVersion &&
    isDeepStrictEqual(contents(quote.lines), contents(lines.map(toQuotedLine)));
  const edited = [
    sameCart ? null : "cart",
    profile.version === quote.profileVersion ? null : "profile",
  ].filter((change) => change !== null);
  if (edited.length > 0) {
    throw stale(`The ${edited.join(" and ")} changed after this preview.`, { changed: edited });
  }

  const assessment = assessCart(cart, profile);
  const { violations, totalPaise } = assessment;
  if (!cart.restaurant || violations.length > 0) {
    const { message, details } = refusal(violations);
    throw stale(message, { ...details, changed: ["availability"] });
  }
  const quotedPrices = new Map(quote.lines.map((line) => [line.dishId, line.unitPricePaise]));
  if (lines.some(({ dish }) => quotedPrices.get(dish.id) !== dish.pricePaise)) {
    throw stale("A price changed after this preview.", {
      changed: ["price"],
      quoted_total: paiseToRupees(quote.totalPaise),
      total: paiseToRupees(totalPaise),
    });
  }
  return { cart, restaurant: cart.restaurant, profile, assessment };
}

const contents = (lines: QuotedLine[]) =>
  lines.map(({ dishId, quantity, friend }) => [dishId, quantity, friend?.memberId]);

function stale(reason: string, details: CommerceError["details"]): CommerceError {
  return new CommerceError(
    "CONFIRMATION_STALE",
    `${reason} Nothing was ordered. Preview the order again.`,
    details,
  );
}

/** Names the order, so a client that lost the first response can find out what happened. */
async function alreadyUsed(tx: DbExecutor, quote: QuoteRow): Promise<CommerceError> {
  const [order] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.quoteId, quote.id));
  return new CommerceError(
    "CONFIRMATION_USED",
    order
      ? `That confirmation already placed order ${order.id}. Track it instead of ordering again.`
      : "That confirmation was the first yes and is used up. Confirm with the second id, or preview again.",
    { order_id: order?.id ?? null },
  );
}

function reconfirmReasons({ totalPaise, ownPaise, limit }: CartAssessment): ReconfirmReason[] {
  const reasons: ReconfirmReason[] = [];
  if (totalPaise > HIGH_VALUE_THRESHOLD_PAISE) reasons.push("ABOVE_2000");
  if (overBy(ownPaise, limit) > 0) reasons.push("OVER_BUDGET");
  return reasons;
}

function reconfirmMessage({ cart, assessment }: CheckedCart): string {
  const { totalPaise, ownPaise, limit } = assessment;
  const reasons = reconfirmReasons(assessment);
  const large = reasons.includes("ABOVE_2000")
    ? `above ${formatRupees(HIGH_VALUE_THRESHOLD_PAISE)}`
    : null;
  const over = reasons.includes("OVER_BUDGET")
    ? `${formatRupees(overBy(ownPaise, limit))} over the spending limit`
    : null;
  // In a group the limit covers only the host's own dishes, so it is no fact about the total.
  const apart = cart.friendLines.length > 0 && over ? ` Your own dishes are ${over}.` : "";
  const because = [large, apart ? null : over].filter((reason) => reason !== null).join(" and ");
  const total = `The total is ${formatRupees(totalPaise)}${because && `, which is ${because}`}.`;
  return `Nothing is ordered yet. ${total}${apart} Ask for a second yes, then place the order with the new confirmation id.`;
}

async function issueQuote(
  tx: DbExecutor,
  ctx: CommerceContext,
  { cart, restaurant, profile, assessment }: CheckedCart,
  stage: Quote["stage"],
): Promise<Quote> {
  const now = ctx.now();
  const { totalPaise, prepMinutes, travelMinutes } = assessment;
  const id = `cnf_${randomBytes(24).toString("base64url")}`;
  const expiresAt = new Date(now.getTime() + QUOTE_LIFETIME_MS);
  const reasons = reconfirmReasons(assessment);
  await tx.insert(quotes).values({
    id,
    userId: ctx.userId,
    cartVersion: cart.version,
    profileVersion: profile.version,
    restaurantId: restaurant.id,
    lines: allLines(cart).map(toQuotedLine),
    totalPaise,
    prepMinutes,
    travelMinutes,
    reconfirmReasons: reasons,
    stage,
    expiresAt,
    createdAt: now,
  });
  return {
    confirmation_id: id,
    stage,
    expires_at: expiresAt.toISOString(),
    expires_in_seconds: QUOTE_LIFETIME_MS / 1000,
    restaurant: toRestaurant(restaurant, profile),
    items: allLines(cart).map(toCartItem),
    total: paiseToRupees(totalPaise),
    eta_minutes: etaMinutes([prepMinutes], travelMinutes),
    deliver_to: { city: profile.city, address: profile.addressLine },
    reconfirmation_required: stage === 1 && reasons.length > 0,
    reconfirm_reasons: reasons,
    warnings: allergenWarnings(profile.unverifiableAllergens),
  };
}

function toQuotedLine(line: CartLine): QuotedLine {
  const { dish, quantity, friend } = line;
  return {
    dishId: dish.id,
    name: dish.name,
    vegType: dish.vegType,
    allergens: [...dish.allergens, ...dish.inferredAllergens],
    unitPricePaise: dish.pricePaise,
    quantity,
    lineTotalPaise: lineTotalPaise(line),
    ...(friend && {
      friend: { memberId: friend.memberId, name: friend.name, spiceLevel: dish.spiceLevel },
    }),
  };
}
