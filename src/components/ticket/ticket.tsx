import type { ReactNode } from "react";
import { type CartChange, rowKey } from "@/client/cart-change";
import type { Cart, Order, Quote } from "@/contract/tools";
import { clockTime, price } from "../food/format";
import { VegMark } from "../food/veg-mark";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Stepper } from "../ui/stepper";
import { ownTotal } from "./by-person";
import { OrderTimeline } from "./order-timeline";
import { Printed } from "./printed";
import { Eta, Lines, Problem, Slip, Total, Warnings } from "./slip";

/** What the pad is showing. The parent owns every transition; this file only draws them. */
export type TicketState =
  | { kind: "empty" }
  | { kind: "draft"; cart: Cart; voided: { total: number } | null }
  | { kind: "quoted"; quote: Quote }
  | { kind: "second_copy"; quote: Quote; limit: number | null }
  /** `cartWaiting`: a cart was started while this order is in front of it. */
  | { kind: "placed"; order: Order; cartWaiting: boolean };

export interface TicketActions {
  onQuantity: (dishId: string, quantity: number) => void;
  onReview: () => void;
  onPlace: () => void;
  onEdit: () => void;
  onCancelOrder: (orderId: string) => void;
  onNewOrder: () => void;
  onBackToCart: () => void;
}

interface TicketProps extends TicketActions {
  state: TicketState;
  /** An action is in flight. Controls lock so one tap cannot become two orders. */
  busy: boolean;
  /** What just moved on the cart, for the draft to show. Nothing else on the pad moves with it. */
  change?: CartChange | null;
  /** The last refusal, in the server's own words. */
  problem: string | null;
  /** Set when the last refusal was only about the user's own limit, which they may lift. */
  onGoOverLimit?: (() => void) | null;
  /** A yes may have become an order, so nothing here may say that it did not. */
  unsure?: boolean;
  /** Sharing the ticket with friends, which is only possible while it can still change. */
  friends?: ReactNode;
  /** Something else on the page announces the steps of the order. */
  quiet?: boolean;
}

export function Ticket({
  state,
  busy,
  change,
  problem,
  onGoOverLimit,
  unsure,
  friends,
  quiet,
  ...actions
}: TicketProps) {
  switch (state.kind) {
    case "empty":
      return (
        <Slip title="Ticket">
          <div className="flex min-h-44 flex-col justify-center gap-1.5 text-carbon">
            <p className="font-semibold text-xl leading-tight">
              {unsure ? "Did it go through?" : "Nothing on it yet"}
            </p>
            {problem ? (
              <Problem>{problem}</Problem>
            ) : (
              <p className="text-carbon-soft">
                Add a dish or ask Genie. Nothing is ordered until you say yes.
              </p>
            )}
          </div>
          {friends}
        </Slip>
      );

    case "draft": {
      const { cart, voided } = state;
      const blocked = cart.issues.length > 0;
      const mine = cart.items.filter((item) => !item.for);
      const theirs = cart.items.filter((item) => item.for);
      return (
        <Slip
          title={cart.restaurant?.name ?? "Ticket"}
          aside={cart.eta_minutes === null ? null : <Eta minutes={cart.eta_minutes} />}
        >
          {voided && <VoidStamp total={voided.total} />}
          {mine.length > 0 && (
            <ul className="divide-y divide-dashed divide-carbon/25">
              {mine.map((item) => (
                <Printed
                  key={item.dish_id}
                  print={change?.added.has(rowKey(item))}
                  flash={change?.changed.has(rowKey(item)) ? item.quantity : null}
                  className="group/row"
                >
                  <div className="flex items-start gap-3 py-3 group-first/row:pt-0">
                    <VegMark type={item.veg_type} className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-snug">{item.name}</p>
                      <p className="numeric mt-0.5 text-carbon-soft text-sm">
                        {price(item.unit_price)} each
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <span className="numeric font-semibold leading-snug">
                        {price(item.line_total)}
                      </span>
                      <Stepper
                        tone="carbon"
                        itemName={item.name}
                        quantity={item.quantity}
                        disabled={busy}
                        onChange={(quantity) => actions.onQuantity(item.dish_id, quantity)}
                      />
                    </div>
                  </div>
                </Printed>
              ))}
            </ul>
          )}
          {theirs.length > 0 && (
            <div
              className={cn(
                "pb-3",
                mine.length > 0 && "border-carbon/25 border-t border-dashed pt-3.5",
              )}
            >
              <Lines items={theirs} change={change} />
            </div>
          )}
          <Total amount={cart.total} from={change?.from} note={budgetNote(cart)} />
          {cart.issues.map((issue) => (
            <Problem key={`${issue.code}-${issue.message}`}>{issue.message}</Problem>
          ))}
          <Warnings items={cart.warnings} />
          {problem && <Problem>{problem}</Problem>}
          {onGoOverLimit && (
            <Button
              variant="carbon"
              className="mt-2 w-full"
              disabled={busy}
              onClick={onGoOverLimit}
            >
              Go over my limit
            </Button>
          )}
          <Button
            size="lg"
            className="mt-4 w-full"
            pending={busy}
            disabled={blocked}
            onClick={actions.onReview}
          >
            Review order for {price(cart.total)}
          </Button>
          {friends}
        </Slip>
      );
    }

    case "quoted": {
      const { quote } = state;
      return (
        <Slip title={quote.restaurant.name} aside={<Eta minutes={quote.eta_minutes} />}>
          <Lines items={quote.items} />
          <Total amount={quote.total} note="No delivery fee or extra charges" />
          <QuoteStamp quote={quote} />
          <Delivery quote={quote} />
          <Warnings items={quote.warnings} />
          {problem && <Problem>{problem}</Problem>}
          <Button size="lg" className="mt-4 w-full" pending={busy} onClick={actions.onPlace}>
            {quote.reconfirmation_required ? "Yes to" : "Place order for"} {price(quote.total)}
          </Button>
          <Button variant="carbon" className="mt-2 w-full" disabled={busy} onClick={actions.onEdit}>
            Change something
          </Button>
        </Slip>
      );
    }

    case "second_copy": {
      const { quote, limit } = state;
      return (
        <div className="relative">
          {/* The signed first copy stays visible underneath. */}
          <div aria-hidden className="perforated absolute inset-x-2 -top-2.5 h-10 bg-canary-edge" />
          <Slip
            tone="pink"
            title="One more yes"
            className="motion-safe:animate-second-copy"
            aside={<Eta minutes={quote.eta_minutes} />}
          >
            <p className="mb-3 text-carbon">{secondCopyReason(quote, limit)}</p>
            <Lines items={quote.items} />
            {/* After a lost answer nobody knows that, and the problem below says so. */}
            <Total amount={quote.total} note={problem ? null : "Nothing has been ordered yet"} />
            <QuoteStamp quote={quote} />
            <Delivery quote={quote} />
            <Warnings items={quote.warnings} />
            {problem && <Problem>{problem}</Problem>}
            <Button size="lg" className="mt-4 w-full" pending={busy} onClick={actions.onPlace}>
              Yes, order for {price(quote.total)}
            </Button>
            <Button
              variant="carbon"
              className="mt-2 w-full"
              disabled={busy}
              onClick={actions.onEdit}
            >
              Change something
            </Button>
          </Slip>
        </div>
      );
    }

    case "placed": {
      const { order, cartWaiting } = state;
      const over = order.status === "DELIVERED" || order.status === "CANCELLED";
      return (
        <Slip title={order.restaurant_name} className="motion-safe:animate-tear-off">
          <OrderTimeline order={order} quiet={quiet} />
          <div className="mt-4 border-carbon/25 border-t border-dashed pt-3.5 text-sm">
            <Lines items={order.items} />
          </div>
          <Total amount={order.total} note={null} />
          {problem && <Problem>{problem}</Problem>}
          {over ? (
            <Button className="mt-4 w-full" onClick={actions.onNewOrder}>
              {cartWaiting ? "Back to your cart" : "Start a new ticket"}
            </Button>
          ) : (
            order.cancellable && (
              <Button
                variant="carbon"
                className="mt-4 w-full"
                pending={busy}
                onClick={() => actions.onCancelOrder(order.order_id)}
              >
                Cancel order
              </Button>
            )
          )}
          {cartWaiting && !over && (
            <Button variant="carbon" className="mt-2 w-full" onClick={actions.onBackToCart}>
              Back to your cart
            </Button>
          )}
        </Slip>
      );
    }
  }
}

/** A quote is a stamp with a lapse time, because it stops being valid and the user should see when. */
function QuoteStamp({ quote }: { quote: Quote }) {
  return (
    <p className="numeric narrow mt-4 inline-block -rotate-2 rounded-md border-2 border-carbon px-2.5 py-1 font-bold text-sm uppercase leading-tight tracking-wide motion-safe:animate-stamp">
      Quoted, good till {clockTime(quote.expires_at)}
    </p>
  );
}

function VoidStamp({ total }: { total: number }) {
  return (
    <p
      role="status"
      className="narrow mb-3 flex items-center gap-2.5 text-danger text-sm leading-tight"
    >
      <span className="-rotate-3 rounded-md border-2 border-danger px-2 py-0.5 font-bold uppercase tracking-wide motion-safe:animate-stamp">
        Void
      </span>
      <span>
        The cart changed, so the <span className="numeric line-through">{price(total)}</span> quote
        no longer counts.
      </span>
    </p>
  );
}

function Delivery({ quote }: { quote: Quote }) {
  const { address, city } = quote.deliver_to;
  return (
    <p className="mt-3 text-sm">
      <span className="font-semibold">To</span> {address ? `${address}, ${city}` : `${city} centre`}
    </p>
  );
}

function budgetNote(cart: Cart): string | null {
  const { limit, over_by, source } = cart.budget;
  if (limit === null) return null;
  const name = source === "request" ? "limit for this meal" : "budget";
  const your = cart.items.some((item) => item.for) ? "your own" : "your";
  return over_by > 0
    ? `${price(over_by)} over ${your} ${price(limit)} ${name}`
    : `${price(limit - ownTotal(cart.items))} left of ${your} ${price(limit)} ${name}`;
}

function secondCopyReason(quote: Quote, limit: number | null): string {
  const aboveThreshold = quote.reconfirm_reasons.includes("ABOVE_2000");
  const overBudget = quote.reconfirm_reasons.includes("OVER_BUDGET") && limit !== null;
  if (aboveThreshold && overBudget) {
    return `This is above ₹2,000 and over your ${price(limit)} limit, so we ask twice.`;
  }
  if (overBudget) {
    return `This is ${price(ownTotal(quote.items) - limit)} over your ${price(limit)} limit, so we ask twice.`;
  }
  return "Orders above ₹2,000 are confirmed twice.";
}
