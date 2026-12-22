import { CommerceError } from "@/contract/errors";
import { formatRupees, paiseToRupees, rupeesToPaise } from "@/domain/money";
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

export function budgetViolation(totalPaise: number, limit: SpendingLimit): Violation | null {
  const over = overBy(totalPaise, limit);
  if (limit.limitPaise === null || over === 0) return null;
  return {
    code: "BUDGET_EXCEEDED",
    message: `A total of ${formatRupees(totalPaise)} is ${formatRupees(over)} over the ${formatRupees(limit.limitPaise)} limit. Choose less, or agree to go over it.`,
    dish_id: null,
    details: {
      total: paiseToRupees(totalPaise),
      limit: paiseToRupees(limit.limitPaise),
      over_by: paiseToRupees(over),
      limit_source: limit.source,
    },
  };
}

const MAX_CAP_RUPEES = 1_000_000;

export function parseCap(maxTotal: number): number {
  if (maxTotal < 1 || maxTotal > MAX_CAP_RUPEES) {
    throw new CommerceError(
      "INVALID_INPUT",
      `max_total must be between 1 and ${MAX_CAP_RUPEES} rupees.`,
      { max_total: maxTotal },
    );
  }
  return rupeesToPaise(maxTotal);
}
