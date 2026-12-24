import { sql } from "drizzle-orm";
import { CommerceError } from "@/contract/errors";
import { formatRupees, paiseToRupees, rupeesToPaise } from "@/domain/money";
import type { DbExecutor } from "../db/client";
import { carts } from "../db/schema";
import type { DishRow } from "./catalogue";
import type { Violation } from "./eligibility";

export interface SpendingLimit {
  limitPaise: number | null;
  source: "profile" | "request" | null;
}

/** The profile budget still applies when someone states a higher limit for one meal (ADR 3). */
export function spendingLimit(budgetPaise: number | null, capPaise: number | null): SpendingLimit {
  if (capPaise !== null && (budgetPaise === null || capPaise < budgetPaise)) {
    return { limitPaise: capPaise, source: "request" };
  }
  return { limitPaise: budgetPaise, source: budgetPaise === null ? null : "profile" };
}

export function overBy(totalPaise: number, { limitPaise }: SpendingLimit): number {
  return limitPaise === null ? 0 : Math.max(0, totalPaise - limitPaise);
}

/** In a shared cart the limit covers the host's own dishes, so the sentence has to say so. */
export function budgetViolation(
  totalPaise: number,
  limit: SpendingLimit,
  shared = false,
): Violation | null {
  const over = overBy(totalPaise, limit);
  if (limit.limitPaise === null || over === 0) return null;
  const sum = shared
    ? `Your own dishes come to ${formatRupees(totalPaise)}, which`
    : `A total of ${formatRupees(totalPaise)}`;
  return {
    code: "BUDGET_EXCEEDED",
    message: `${sum} is ${formatRupees(over)} over the ${formatRupees(limit.limitPaise)} limit. Choose less, or agree to go over it.`,
    dish_id: null,
    details: {
      total: paiseToRupees(totalPaise),
      limit: paiseToRupees(limit.limitPaise),
      over_by: paiseToRupees(over),
      limit_source: limit.source,
    },
  };
}

/** "A dessert under 150" is about one dish in one edit, so the cart never stores this limit. */
export function dishPriceViolation(
  dish: Pick<DishRow, "id" | "name" | "pricePaise">,
  limitPaise: number | null,
): Violation | null {
  if (limitPaise === null || dish.pricePaise <= limitPaise) return null;
  const over = dish.pricePaise - limitPaise;
  return {
    code: "BUDGET_EXCEEDED",
    message: `${dish.name} is ${formatRupees(dish.pricePaise)}, which is ${formatRupees(over)} over the ${formatRupees(limitPaise)} limit for a dish. Choose another, or agree to go over it.`,
    dish_id: dish.id,
    details: {
      total: paiseToRupees(dish.pricePaise),
      limit: paiseToRupees(limitPaise),
      over_by: paiseToRupees(over),
      limit_source: "dish",
    },
  };
}

/**
 * For when the budget itself changes: a yes to going over the old one says nothing about the new
 * one. The version moves too, so a question Genie still has open about the old budget lapses.
 */
export async function forgetOverBudgetYes(tx: DbExecutor, userId: string): Promise<void> {
  await tx
    .insert(carts)
    .values({ userId })
    .onConflictDoUpdate({
      target: carts.userId,
      set: { overBudgetAccepted: false, version: sql`${carts.version} + 1` },
    });
}

const MAX_CAP_RUPEES = 1_000_000;

export function parseCap(rupees: number, field: "max_total" | "max_price"): number {
  if (rupees < 1 || rupees > MAX_CAP_RUPEES) {
    throw new CommerceError(
      "INVALID_INPUT",
      `${field} must be between 1 and ${MAX_CAP_RUPEES} rupees.`,
      { [field]: rupees },
    );
  }
  return rupeesToPaise(rupees);
}
