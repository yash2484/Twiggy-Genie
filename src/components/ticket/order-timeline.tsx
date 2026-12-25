import { Check, X } from "lucide-react";
import type { Order, OrderStatus } from "@/contract/tools";
import { clockTime } from "../food/format";
import { cn } from "../ui/cn";

/** The words for each step, on the ticket and in the chat. */
export const STEP: Record<OrderStatus, { label: string; now: string }> = {
  PLACED: { label: "Placed", now: "Waiting for the restaurant to accept" },
  ACCEPTED: { label: "Accepted", now: "The restaurant has your order" },
  PREPARING: { label: "Preparing", now: "Your food is being cooked" },
  OUT_FOR_DELIVERY: { label: "Out for delivery", now: "On the way to you" },
  DELIVERED: { label: "Delivered", now: "Delivered. Enjoy your meal" },
  CANCELLED: { label: "Cancelled", now: "Cancelled. Nothing will be delivered" },
};

export function OrderTimeline({
  order,
  to = "you",
  quiet = false,
}: {
  order: Pick<Order, "status" | "timeline">;
  /** Who it is being delivered to. In a group order that is the host. */
  to?: string;
  /** The chat beside it announces the same steps, and a screen reader should hear them once. */
  quiet?: boolean;
}) {
  const steps = order.timeline;
  const current = steps.findLastIndex((step) => step.reached);
  return (
    <div>
      <p role={quiet ? undefined : "status"} className="font-semibold text-lg leading-tight">
        {order.status === "OUT_FOR_DELIVERY" ? `On the way to ${to}` : STEP[order.status].now}
      </p>
      <ol className="mt-3">
        {steps.map((step, index) => {
          const cancelled = step.status === "CANCELLED";
          const last = index === steps.length - 1;
          return (
            <li
              key={step.status}
              aria-current={index === current ? "step" : undefined}
              className="relative flex gap-3 pb-3.5 last:pb-0"
            >
              {!last && (
                <span
                  aria-hidden
                  className={cn(
                    "absolute top-5 bottom-0 left-[9px] w-0.5",
                    index < current ? "bg-carbon" : "bg-carbon/20",
                  )}
                />
              )}
              <span
                aria-hidden
                className={cn(
                  "relative grid size-5 shrink-0 place-items-center rounded-full border-2",
                  cancelled
                    ? "border-danger bg-danger text-white"
                    : step.reached
                      ? "border-carbon bg-carbon text-canary"
                      : "border-carbon/35",
                )}
              >
                {cancelled ? (
                  <X size={12} strokeWidth={3.5} />
                ) : index === current && step.status !== "DELIVERED" ? (
                  <span className="size-2 rounded-full bg-canary" />
                ) : (
                  step.reached && <Check size={12} strokeWidth={3.5} />
                )}
              </span>
              <span
                className={cn(
                  "flex flex-1 justify-between gap-3 leading-tight",
                  index === current && "font-semibold",
                  !step.reached && "text-carbon-soft",
                )}
              >
                {STEP[step.status].label}
                <span className="numeric narrow text-sm">
                  {step.reached ? clockTime(step.at) : `about ${clockTime(step.at)}`}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-carbon-soft text-sm">
        Simulated delivery. It runs faster than a real one.
      </p>
    </div>
  );
}
