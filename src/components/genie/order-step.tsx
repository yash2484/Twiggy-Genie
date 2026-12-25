import { useLiveOrder } from "@/client/use-live-order";
import type { Order } from "@/contract/tools";
import { clockTime, price } from "../food/format";
import { STEP } from "../ticket/order-timeline";
import { cn } from "../ui/cn";
import type { OrderLine } from "./order-lines";

/** The steps after which the user has something to do or know, in the ticket's own words. */
const SENTENCES: Partial<Record<OrderLine["status"], string>> = {
  OUT_FOR_DELIVERY: `${STEP.OUT_FOR_DELIVERY.now}.`,
  DELIVERED: `${STEP.DELIVERED.now}.`,
  CANCELLED: `${STEP.CANCELLED.now}.`,
};

export function OrderStep({ line }: { line: OrderLine }) {
  const sentence = line.brief ? undefined : SENTENCES[line.status];
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 before:h-px before:min-w-4 before:flex-1 before:bg-line-strong after:h-px after:min-w-4 after:flex-1 after:bg-line-strong">
        <p className="numeric flex min-w-0 flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-center text-ink-soft leading-tight">
          <span
            className={cn(
              "narrow -rotate-2 rounded-md border-2 px-2 py-0.5 font-bold text-sm uppercase tracking-wide",
              line.status === "CANCELLED"
                ? "border-danger text-danger"
                : "border-carbon text-carbon",
              line.live && "motion-safe:animate-stamp",
            )}
          >
            {STEP[line.status].label}
          </span>{" "}
          <span>{clockTime(line.at)}</span>{" "}
          {/* Always there for a screen reader. Text added to old lines later would be read again. */}
          <span className={cn("wrap-anywhere", !line.named && "sr-only")}>
            {line.restaurant}
            {line.total !== null && `, ${price(line.total)}`}
          </span>
        </p>
      </div>
      {sentence && <p className="max-w-prose text-lg leading-snug">{sentence}</p>}
    </div>
  );
}

/** Keeps one order moving. One of these per order means one stream per order. */
export function FollowOrder({ order }: { order: Order }) {
  useLiveOrder(order.order_id, order);
  return null;
}
