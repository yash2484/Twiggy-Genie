"use client";

import { createPortal } from "react-dom";
import { AddControl, RefusalNote } from "./add-control";
import { DishPhoto } from "./dish-photo";
import { useShownVersion, type VersionedDishProps, VersionPicker } from "./dish-versions";
import { price } from "./format";
import { VegMark } from "./veg-mark";
import { allergenEvidence, dishFacts } from "./words";

/** A dish in a row that scrolls sideways. Search returns only dishes the reader can order. */
export function DishCard({
  dish,
  avoid,
  list,
  notes,
}: VersionedDishProps & {
  /** Under the row. A refusal needs more width than a card has. */
  notes: HTMLElement | null;
}) {
  const { shown, add, show } = useShownVersion(dish, list);
  return (
    <li className="flex shrink-0 basis-[44%] snap-start flex-col sm:basis-[28.5%]">
      <div className="relative pb-4">
        <DishPhoto
          name={shown.name}
          sizes="(min-width: 640px) 220px, 44vw"
          className="aspect-4/3 w-full"
        />
        <div className="absolute right-2 bottom-0">
          <AddControl itemName={shown.name} state={add} />
        </div>
      </div>
      <div className="mt-2.5 flex items-start gap-2">
        <VegMark type={shown.veg_type} className="mt-0.5" />
        <h3 className="font-semibold text-base leading-tight tracking-normal">{shown.name}</h3>
      </div>
      <p className="numeric mt-1.5 font-semibold text-lg leading-none">{price(shown.price)}</p>
      <p className="numeric mt-1.5 text-ink-soft text-sm leading-snug">{dishFacts(shown)}</p>
      <p className="mt-1 text-ink-soft text-sm leading-snug">{allergenEvidence(shown, avoid)}</p>
      <div className="mt-auto pt-1">
        <VersionPicker dish={dish} avoid={avoid} list={list} shown={shown} onShow={show} />
      </div>
      {notes && createPortal(<RefusalNote state={add} />, notes)}
    </li>
  );
}
