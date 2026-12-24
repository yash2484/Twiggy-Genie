"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { Dish } from "@/contract/tools";
import type { Allergen } from "@/domain/allergens";
import { Sheet } from "../ui/sheet";
import { AddControl, type AddDish, type DishList, RefusalNote, useAddDish } from "./add-control";
import { price } from "./format";
import { VegMark } from "./veg-mark";
import { type DishVersions, priceRange } from "./versions";
import { allergenEvidence, dishFacts } from "./words";

export interface VersionedDishProps {
  dish: DishVersions;
  /** The reader's own allergies, to say what the labels do and do not list. */
  avoid: readonly Allergen[];
  list: DishList;
}

/**
 * The version a card stands for: the one the reader last touched, else one already on their list,
 * else the first. Everything on the card is about that one, so Add adds what the card says.
 */
export function useShownVersion({ versions }: DishVersions, list: DishList) {
  const [touched, setTouched] = useState<string | null>(null);
  const shown =
    versions.find((version) => version.dish_id === touched) ??
    versions.find((version) => list.quantityOf(version.dish_id) > 0) ??
    versions[0];
  const add = useAddDish(list, shown.dish_id);
  return { shown, add: noting(add, () => setTouched(shown.dish_id)), show: setTouched };
}

/** Runs `note` before any change, so a card does not switch version under the reader's finger. */
function noting(add: AddDish, note: () => void): AddDish {
  return {
    ...add,
    add: () => {
      note();
      add.add();
    },
    setQuantity: (quantity) => {
      note();
      add.setQuantity(quantity);
    },
  };
}

/** Opens the other versions of a dish. Shows nothing for a dish that has only one. */
export function VersionPicker({
  dish,
  avoid,
  list,
  shown,
  onShow,
}: VersionedDishProps & { shown: Dish; onShow: (dishId: string) => void }) {
  const [open, setOpen] = useState(false);
  const { name, versions } = dish;
  if (versions.length === 1) return null;
  const others = versions.filter(
    (version) => version !== shown && list.quantityOf(version.dish_id) > 0,
  ).length;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="numeric -ml-2 inline-flex min-h-9 items-center gap-1 rounded-control px-2 text-left font-semibold text-leaf-800 text-sm leading-tight hover:bg-leaf-100"
      >
        <span>
          {versions.length} versions<span className="sr-only"> of {name}</span>
          {priceRange(dish)}
          {others > 0 && `, ${others} more added`}
        </span>
        <ChevronDown aria-hidden size={16} className="shrink-0" />
      </button>
      {open && (
        <Sheet
          onClose={() => setOpen(false)}
          title={
            <span className="flex items-start gap-2.5">
              <VegMark type={shown.veg_type} className="mt-1" />
              {name}
            </span>
          }
        >
          <p className="pt-3 text-ink-soft text-sm leading-snug">
            {allergenEvidence(shown, avoid)}. The same for every version.
          </p>
          <ul className="mt-1 divide-y divide-line">
            {versions
              .toSorted((a, b) => a.price - b.price)
              .map((version) => (
                <VersionRow
                  key={version.dish_id}
                  version={version}
                  list={list}
                  onTouch={() => onShow(version.dish_id)}
                />
              ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}

function VersionRow({
  version,
  list,
  onTouch,
}: {
  version: Dish;
  list: DishList;
  onTouch: () => void;
}) {
  const add = noting(useAddDish(list, version.dish_id), onTouch);
  return (
    <li className="py-3.5">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">{version.name}</p>
          <p className="numeric mt-1 flex flex-wrap items-baseline gap-x-2 text-ink-soft text-sm">
            <span className="font-semibold text-base text-ink">{price(version.price)}</span>
            {dishFacts(version)}
          </p>
        </div>
        {/* Several versions can share a name. The price tells their buttons apart. */}
        <AddControl itemName={`${version.name} at ${price(version.price)}`} state={add} />
      </div>
      <RefusalNote state={add} />
    </li>
  );
}
