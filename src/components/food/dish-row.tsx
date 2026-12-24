"use client";

import { cn } from "../ui/cn";
import { AddControl, RefusalNote } from "./add-control";
import { DishPhoto } from "./dish-photo";
import { useShownVersion, type VersionedDishProps, VersionPicker } from "./dish-versions";
import { price } from "./format";
import { VegMark } from "./veg-mark";
import { allergenEvidence, dishFacts } from "./words";

/** A dish across the page: on a menu, and in search results with only a dish or two each. */
export function DishRow({ dish, avoid, list }: VersionedDishProps) {
  const { shown, add, show } = useShownVersion(dish, list);
  const blocked = !shown.orderable;
  return (
    <li className="py-5">
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2.5">
            <VegMark type={shown.veg_type} className="mt-0.5" />
            <h3
              className={cn(
                "font-semibold text-lg leading-tight tracking-normal",
                blocked && "text-ink-soft",
              )}
            >
              {shown.name}
            </h3>
          </div>
          <p className="numeric mt-1.5 flex flex-wrap items-baseline gap-x-2.5">
            <span className="font-semibold text-lg leading-none">{price(shown.price)}</span>
            <span className="text-ink-soft">{dishFacts(shown)}</span>
          </p>
          {blocked ? (
            <ul className="mt-2 text-danger text-sm leading-snug">
              {shown.blocked_reasons.map((reason) => (
                <li key={reason.code}>{reason.message}</li>
              ))}
              {dish.versions.length > 1 && (
                <li className="text-ink-soft">
                  The same goes for all {dish.versions.length} versions of it.
                </li>
              )}
            </ul>
          ) : (
            <>
              <p className="mt-2 text-ink-soft text-sm leading-snug">
                {allergenEvidence(shown, avoid)}
              </p>
              <div className="mt-1">
                <VersionPicker dish={dish} avoid={avoid} list={list} shown={shown} onShow={show} />
              </div>
            </>
          )}
        </div>
        <div className="relative w-28 shrink-0 self-start pb-4 sm:w-32">
          <DishPhoto name={shown.name} muted={blocked} className="aspect-square w-full" />
          {!blocked && (
            <div className="absolute inset-x-0 bottom-0 flex justify-center">
              <AddControl itemName={shown.name} state={add} />
            </div>
          )}
        </div>
      </div>
      <RefusalNote state={add} />
    </li>
  );
}
