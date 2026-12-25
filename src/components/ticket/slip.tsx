import { Bike, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { type CartChange, rowKey } from "@/client/cart-change";
import type { CartItem } from "@/contract/tools";
import { price } from "../food/format";
import { VegMark } from "../food/veg-mark";
import { cn } from "../ui/cn";
import { Amount } from "./amount";
import { byPerson } from "./by-person";
import { Printed } from "./printed";

/** The paper itself, and the parts every slip is made of. */
export function Slip({
  tone = "canary",
  label = "Your ticket",
  title,
  aside,
  className,
  children,
}: {
  tone?: "canary" | "pink";
  /** Read out in place of a heading. Paper that is not the user's ticket has to say so. */
  label?: string;
  title: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    // The shadow sits on a wrapper because the mask that cuts the perforations would clip it.
    <div className="drop-shadow-[0_6px_10px_oklch(0.3_0.04_158/0.14)]">
      <section
        aria-label={label}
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

export function Eta({ minutes }: { minutes: number }) {
  return (
    <span className="numeric narrow inline-flex shrink-0 items-center gap-1.5 font-semibold">
      <Bike aria-hidden size={17} />
      {minutes} min
    </span>
  );
}

/** Dishes that cannot be edited here, each friend's under their name. */
export function Lines({
  items,
  change,
}: {
  items: readonly Omit<CartItem, "spice_level">[];
  /** Only for a cart that can still change. */
  change?: CartChange | null;
}) {
  return (
    // The space above the dishes is a margin, so it can fold into the margin of whatever is over it.
    <div className="mt-4 first:mt-0">
      {byPerson(items).map(({ friend, lines }) => {
        // A friend's first dishes print with their name, so the name does not arrive ahead of them.
        const arrives = friend !== "" && lines.every((item) => change?.added.has(rowKey(item)));
        return (
          <Printed as="div" key={friend} print={arrives} className="group/person">
            <div className="pt-4 group-first/person:pt-0">
              {friend && <FriendName>{friend}</FriendName>}
              <ul>
                {lines.map((item) => (
                  <Printed
                    key={item.dish_id}
                    print={!arrives && change?.added.has(rowKey(item))}
                    flash={change?.changed.has(rowKey(item)) ? item.quantity : null}
                    className="group/row"
                  >
                    <div className="flex items-start gap-3 pt-2 group-first/row:pt-0">
                      <VegMark type={item.veg_type} className="mt-0.5" />
                      <span className="min-w-0 flex-1 leading-snug">
                        <span className="numeric font-semibold">{item.quantity} ×</span> {item.name}
                      </span>
                      <span className="numeric font-semibold leading-snug">
                        {price(item.line_total)}
                      </span>
                    </div>
                  </Printed>
                ))}
              </ul>
            </div>
          </Printed>
        );
      })}
    </div>
  );
}

export function FriendName({ children }: { children: string }) {
  return (
    <h3 className="wrap-anywhere mb-1.5 font-semibold text-base tracking-normal">
      Picked by {children}
    </h3>
  );
}

export function Total({
  label = "Total",
  amount,
  from,
  note,
}: {
  label?: string;
  amount: number;
  /** What a cart that just changed had totalled, to count from. */
  from?: number | null;
  note: string | null;
}) {
  return (
    <div className="mt-3 border-carbon/70 border-t pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">{label}</span>
        <span className="numeric font-bold text-2xl leading-none">
          <Amount value={amount} from={from} />
        </span>
      </div>
      {note && <p className="mt-1 text-carbon-soft text-sm">{note}</p>}
    </div>
  );
}

export function Problem({ children }: { children: ReactNode }) {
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

export function Warnings({ items }: { items: readonly string[] }) {
  return items.map((warning) => (
    <p key={warning} className="mt-3 text-carbon-soft text-sm leading-snug">
      {warning}
    </p>
  ));
}
