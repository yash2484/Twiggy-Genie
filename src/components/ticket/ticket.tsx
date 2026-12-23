import { Bike, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { Cart, Order, Quote } from "@/contract/tools";
import { clockTime, price } from "../food/format";
import { VegMark } from "../food/veg-mark";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Stepper } from "../ui/stepper";
import { OrderTimeline } from "./order-timeline";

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
  onPlace: (confirmationId: string) => void;
  onEdit: () => void;
  onCancelOrder: (orderId: string) => void;
  onNewOrder: () => void;
  onBackToCart: () => void;
}

interface TicketProps extends TicketActions {
  state: TicketState;
  /** An action is in flight. Controls lock so one tap cannot become two orders. */
  busy: boolean;
  /** The last refusal, in the server's own words. */
  problem: string | null;
}

export function Ticket({ state, busy, problem, ...actions }: TicketProps) {
  switch (state.kind) {
    case "empty":
      return (
        <Slip tone="canary" title="Ticket">
          <div className="flex min-h-44 flex-col justify-center gap-1.5 text-carbon">
            <p className="font-semibold text-xl leading-tight">Nothing on it yet</p>
            <p className="text-carbon-soft">
              Add a dish or ask Genie. Nothing is ordered until you say yes.
            </p>
          </div>
        </Slip>
      );

    case "draft": {
      const { cart, voided } = state;
      const blocked = cart.issues.length > 0;
      return (
        <Slip
          tone="canary"
          title={cart.restaurant?.name ?? "Ticket"}
          aside={cart.eta_minutes === null ? null : <Eta minutes={cart.eta_minutes} />}
        >
          {voided && <VoidStamp total={voided.total} />}
          <ul className="divide-y divide-dashed divide-carbon/25">
            {cart.items.map((item) => (
              <li key={item.dish_id} className="flex items-start gap-3 py-3 first:pt-0">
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
              </li>
            ))}
          </ul>
          <Total amount={cart.total} note={budgetNote(cart)} />
          {cart.issues.map((issue) => (
            <Problem key={`${issue.code}-${issue.dish_id}`}>{issue.message}</Problem>
          ))}
          <Warnings items={cart.warnings} />
          {problem && <Problem>{problem}</Problem>}
          <Button
            size="lg"
            className="mt-4 w-full"
            pending={busy}
            disabled={blocked}
            onClick={actions.onReview}
          >
            Review order for {price(cart.total)}
          </Button>
        </Slip>
      );
    }

    case "quoted": {
      const { quote } = state;
      return (
        <Slip
          tone="canary"
          title={quote.restaurant.name}
          aside={<Eta minutes={quote.eta_minutes} />}
        >
          <QuotedLines quote={quote} />
          <Total amount={quote.total} note="No delivery fee or extra charges" />
          <QuoteStamp quote={quote} />
          <Delivery quote={quote} />
          <Warnings items={quote.warnings} />
          {problem && <Problem>{problem}</Problem>}
          <Button
            size="lg"
            className="mt-4 w-full"
            pending={busy}
            onClick={() => actions.onPlace(quote.confirmation_id)}
          >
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
            <QuotedLines quote={quote} />
            {/* After a lost answer nobody knows that, and the problem below says so. */}
            <Total amount={quote.total} note={problem ? null : "Nothing has been ordered yet"} />
            <QuoteStamp quote={quote} />
            <Delivery quote={quote} />
            <Warnings items={quote.warnings} />
            {problem && <Problem>{problem}</Problem>}
            <Button
              size="lg"
              className="mt-4 w-full"
              pending={busy}
              onClick={() => actions.onPlace(quote.confirmation_id)}
            >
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
        <Slip tone="canary" title={order.restaurant_name} className="motion-safe:animate-tear-off">
          <OrderTimeline order={order} />
          <ul className="mt-4 border-carbon/25 border-t border-dashed pt-3 text-sm">
            {order.items.map((item) => (
              <li key={item.dish_id} className="flex justify-between gap-3 py-0.5">
                <span>
                  <span className="numeric font-semibold">{item.quantity} ×</span> {item.name}
                </span>
                <span className="numeric">{price(item.line_total)}</span>
              </li>
            ))}
          </ul>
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

function Slip({
  tone,
  title,
  aside,
  className,
  children,
}: {
  tone: "canary" | "pink";
  title: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    // The shadow sits on a wrapper because the mask that cuts the perforations would clip it.
    <div className="drop-shadow-[0_6px_10px_oklch(0.3_0.04_158/0.14)]">
      <section
        aria-label="Your ticket"
        className={cn(
          "perforated relative px-5 pt-6 pb-7 text-carbon",
          tone === "canary" ? "bg-canary" : "bg-pink",
          className,
        )}
      >
        <header className="mb-4 flex items-baseline justify-between gap-3 border-carbon/70 border-b-2 pb-2.5">
          <h2 className="text-xl">{title}</h2>
          {aside}
        </header>
        {children}
      </section>
    </div>
  );
}

function Eta({ minutes }: { minutes: number }) {
  return (
    <span className="numeric narrow inline-flex shrink-0 items-center gap-1.5 font-semibold">
      <Bike aria-hidden size={17} />
      {minutes} min
    </span>
  );
}

function QuotedLines({ quote }: { quote: Quote }) {
  return (
    <ul className="space-y-2">
      {quote.items.map((item) => (
        <li key={item.dish_id} className="flex items-start gap-3">
          <VegMark type={item.veg_type} className="mt-0.5" />
          <span className="min-w-0 flex-1 leading-snug">
            <span className="numeric font-semibold">{item.quantity} ×</span> {item.name}
          </span>
          <span className="numeric font-semibold leading-snug">{price(item.line_total)}</span>
        </li>
      ))}
    </ul>
  );
}

function Total({ amount, note }: { amount: number; note: string | null }) {
  return (
    <div className="mt-3 border-carbon/70 border-t pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">Total</span>
        <span className="numeric font-bold text-2xl leading-none">{price(amount)}</span>
      </div>
      {note && <p className="mt-1 text-carbon-soft text-sm">{note}</p>}
    </div>
  );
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

function Problem({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="mt-3 flex gap-2 rounded-control bg-danger-soft px-3 py-2 text-danger text-sm leading-snug"
    >
      <TriangleAlert aria-hidden size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function Warnings({ items }: { items: string[] }) {
  return items.map((warning) => (
    <p key={warning} className="mt-3 text-carbon-soft text-sm leading-snug">
      {warning}
    </p>
  ));
}

function budgetNote(cart: Cart): string | null {
  const { limit, over_by, source } = cart.budget;
  if (limit === null) return null;
  const name = source === "request" ? "limit for this meal" : "budget";
  return over_by > 0
    ? `${price(over_by)} over your ${price(limit)} ${name}`
    : `${price(limit - cart.total)} left of your ${price(limit)} ${name}`;
}

function secondCopyReason(quote: Quote, limit: number | null): string {
  const aboveThreshold = quote.reconfirm_reasons.includes("ABOVE_2000");
  const overBudget = quote.reconfirm_reasons.includes("OVER_BUDGET") && limit !== null;
  if (aboveThreshold && overBudget) {
    return `This is above ₹2,000 and over your ${price(limit)} limit, so we ask twice.`;
  }
  if (overBudget) {
    return `This is ${price(quote.total - limit)} over your ${price(limit)} limit, so we ask twice.`;
  }
  return "Orders above ₹2,000 are confirmed twice.";
}
