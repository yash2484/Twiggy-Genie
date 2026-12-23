"use client";

import type { Dish } from "@/contract/tools";
import type { Allergen } from "@/domain/allergens";
import { cn } from "../ui/cn";
import { AddControl, type AddDish, RefusalNote, useAddDish } from "./add-control";
import { DishPhoto } from "./dish-photo";
import { price } from "./format";
import { VegMark } from "./veg-mark";
import { allergenEvidence, spiceWord } from "./words";

interface DishProps {
  dish: Dish;
  /** The reader's own allergies, to say what the labels do and do not list. */
  avoid: readonly Allergen[];
}

/** A dish that goes on the user's own ticket. */
export function TicketDish(props: DishProps) {
  return <DishRow {...props} add={useAddDish(props.dish)} />;
}

export function DishRow({ dish, avoid, add }: DishProps & { add: AddDish }) {
  const blocked = !dish.orderable;
  return (
    <li className="py-5">
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2.5">
            <VegMark type={dish.veg_type} className="mt-0.5" />
            <h3
              className={cn(
                "font-semibold text-lg leading-tight tracking-normal",
                blocked && "text-ink-soft",
              )}
            >
              {dish.name}
            </h3>
          </div>
          <p className="numeric mt-1.5 flex flex-wrap items-baseline gap-x-2.5">
            <span className="font-semibold text-lg leading-none">{price(dish.price)}</span>
            <span className="text-ink-soft">
              {dish.eta_minutes} min · {spiceWord(dish.spice_level)} · rated {dish.rating}
            </span>
          </p>
          {blocked ? (
            <ul className="mt-2 text-danger text-sm leading-snug">
              {dish.blocked_reasons.map((reason) => (
                <li key={reason.code}>{reason.message}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-ink-soft text-sm leading-snug">
              {allergenEvidence(dish, avoid)}
            </p>
          )}
        </div>
        <div className="relative w-28 shrink-0 pb-4 sm:w-32">
          <DishPhoto name={dish.name} muted={blocked} className="aspect-square w-full" />
          {!blocked && (
            <div className="absolute inset-x-0 bottom-0 flex justify-center">
              <AddControl dish={dish} state={add} />
            </div>
          )}
        </div>
      </div>
      <RefusalNote state={add} />
    </li>
  );
}
