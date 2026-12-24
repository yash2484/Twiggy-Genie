"use client";

import { type ReactNode, useState } from "react";
import type { JoinedGroup } from "@/contract/group";
import type { Dish } from "@/contract/tools";
import type { Allergen } from "@/domain/allergens";
import { Button } from "../ui/button";
import { DishRowSkeleton, Skeleton } from "../ui/skeleton";
import type { DishList } from "./add-control";
import { DishRow } from "./dish-row";
import { PhotoNote } from "./photo-note";
import { type DishVersions, groupVersions, topRatedFirst } from "./versions";

/** One restaurant's menu: what the reader can order, then what they cannot and why. */
export function MenuBody({
  restaurant,
  away,
  intro,
  dishes,
  warnings,
  avoid,
  list,
}: {
  restaurant: NonNullable<JoinedGroup["restaurant"]>;
  /** "18 min away", or whose door it is measured from. */
  away: string;
  intro?: ReactNode;
  dishes: readonly Dish[];
  warnings: readonly string[];
  /** The reader's own allergies. */
  avoid: readonly Allergen[];
  list: DishList;
}) {
  const [showBlocked, setShowBlocked] = useState(false);
  const all = groupVersions(topRatedFirst(dishes));
  const orderable = all.filter(({ versions }) => versions[0].orderable);
  const blocked = all.filter(({ versions }) => !versions[0].orderable);
  const rows = (items: DishVersions[]) => (
    <ul className="grid gap-x-10 divide-y divide-line xl:grid-cols-2 xl:divide-y-0">
      {items.map((dish) => (
        <DishRow key={dish.versions[0].dish_id} dish={dish} avoid={avoid} list={list} />
      ))}
    </ul>
  );
  return (
    <>
      <header className="mt-2 border-line border-b pb-5">
        <h1 className="text-3xl">{restaurant.name}</h1>
        <p className="numeric mt-1.5 text-ink-soft">
          {restaurant.cuisine} · rated {restaurant.rating} · open {restaurant.open_hours} · {away}
        </p>
        {intro}
        {!restaurant.is_open && (
          <p className="mt-3 font-semibold text-danger">
            Closed right now, so it cannot take orders.
          </p>
        )}
        {warnings.map((warning) => (
          <p key={warning} className="mt-3 text-caution">
            {warning}
          </p>
        ))}
      </header>
      <h2 className="sr-only">Menu</h2>
      {orderable.length > 0
        ? rows(orderable)
        : restaurant.is_open && (
            <p className="pt-6 text-lg">Nothing on this menu fits your food rules.</p>
          )}
      {blocked.length > 0 && (
        <section className="mt-6 border-line border-t pt-6">
          <h2 className="text-xl">
            {blocked.length} {blocked.length === 1 ? "dish" : "dishes"} you cannot order here
          </h2>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            aria-expanded={showBlocked}
            onClick={() => setShowBlocked((open) => !open)}
          >
            {showBlocked ? "Hide them" : "Show them and why"}
          </Button>
          {showBlocked && rows(blocked)}
        </section>
      )}
      <PhotoNote />
    </>
  );
}

export function MenuSkeleton() {
  return (
    <div className="px-4 pt-6 sm:px-6">
      <Skeleton className="h-9 w-72" />
      <div className="mt-6 grid gap-x-10 xl:grid-cols-2">
        {["a", "b", "c", "d"].map((key) => (
          <DishRowSkeleton key={key} />
        ))}
      </div>
    </div>
  );
}
