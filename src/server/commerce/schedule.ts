import type { Order, OrderStatus } from "@/contract/tools";

/** How fast the simulated kitchen and rider run. Every order says it is simulated. */
export const SIMULATION = {
  acceptedAfterSeconds: 15,
  preparingAfterSeconds: 60,
  secondsPerPrepMinute: 5,
  secondsPerTravelMinute: 5,
} as const;

export interface Schedule {
  placedAt: Date;
  acceptedAt: Date;
  preparingAt: Date;
  outForDeliveryAt: Date;
  deliveredAt: Date;
}

export function buildSchedule(
  placedAt: Date,
  prepMinutes: number,
  travelMinutes: number,
): Schedule {
  const after = (seconds: number) => new Date(placedAt.getTime() + seconds * 1000);
  const { acceptedAfterSeconds, preparingAfterSeconds } = SIMULATION;
  const outAfter = preparingAfterSeconds + prepMinutes * SIMULATION.secondsPerPrepMinute;
  return {
    placedAt,
    acceptedAt: after(acceptedAfterSeconds),
    preparingAt: after(preparingAfterSeconds),
    outForDeliveryAt: after(outAfter),
    deliveredAt: after(outAfter + travelMinutes * SIMULATION.secondsPerTravelMinute),
  };
}

type OrderProgress = Pick<
  Order,
  "status" | "timeline" | "next_status" | "next_status_in_seconds" | "cancellable"
>;

/** Status is the latest step whose time has passed (ADR 4). Nothing ever writes a status. */
export function orderProgress(
  order: Schedule & { cancelledAt: Date | null },
  now: Date,
): OrderProgress {
  const steps: { status: OrderStatus; at: Date }[] = [
    { status: "PLACED", at: order.placedAt },
    { status: "ACCEPTED", at: order.acceptedAt },
    { status: "PREPARING", at: order.preparingAt },
    { status: "OUT_FOR_DELIVERY", at: order.outForDeliveryAt },
    { status: "DELIVERED", at: order.deliveredAt },
  ];

  const { cancelledAt } = order;
  if (cancelledAt) {
    const reached = steps.filter((step) => step.at <= cancelledAt);
    return {
      status: "CANCELLED",
      timeline: [...reached, { status: "CANCELLED" as const, at: cancelledAt }].map((step) => ({
        status: step.status,
        at: step.at.toISOString(),
        reached: true,
      })),
      next_status: null,
      next_status_in_seconds: null,
      cancellable: false,
    };
  }

  const status = steps.findLast((step) => step.at <= now)?.status ?? "PLACED";
  const next = steps.find((step) => step.at > now) ?? null;
  return {
    status,
    timeline: steps.map((step) => ({
      status: step.status,
      at: step.at.toISOString(),
      reached: step.at <= now,
    })),
    next_status: next?.status ?? null,
    next_status_in_seconds: next ? Math.ceil((next.at.getTime() - now.getTime()) / 1000) : null,
    cancellable: now < order.preparingAt,
  };
}
