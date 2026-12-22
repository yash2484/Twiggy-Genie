"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/client/api";
import { useProfile } from "@/client/profile-context";
import type { Dish } from "@/contract/tools";
import { DishRow } from "../food/dish-row";
import { PhotoNote } from "../food/photo-note";
import { Button, buttonClass } from "../ui/button";
import { Notice } from "../ui/notice";
import { DishRowSkeleton, Skeleton } from "../ui/skeleton";

export function Menu({ restaurantId }: { restaurantId: string }) {
  const profile = useProfile();
  const [showBlocked, setShowBlocked] = useState(false);
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["menu", restaurantId],
    queryFn: () => api.menu(restaurantId),
  });

  if (error) {
    return (
      <div className="px-4 sm:px-6">
        <Notice
          title="We could not open this menu"
          action={
            <div className="flex gap-2">
              <Button onClick={() => refetch()}>Try again</Button>
              <Link href="/explore" className={buttonClass("secondary")}>
                Back to Explore
              </Link>
            </div>
          }
        >
          {error.message}
        </Notice>
      </div>
    );
  }

  if (isPending) {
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

  const { restaurant, dishes, warnings } = data;
  const orderable = dishes.filter((dish) => dish.orderable);
  const blocked = dishes.filter((dish) => !dish.orderable);
  const list = (items: Dish[]) => (
    <ul className="grid gap-x-10 divide-y divide-line xl:grid-cols-2 xl:divide-y-0">
      {items.map((dish) => (
        <DishRow key={dish.dish_id} dish={dish} avoid={profile.allergens} />
      ))}
    </ul>
  );

  return (
    <div className="px-4 pt-5 pb-16 sm:px-6">
      <Link
        href="/explore"
        className="-ml-2 inline-flex min-h-9 items-center gap-1.5 rounded-control px-2 font-medium text-leaf-800 hover:bg-leaf-100"
      >
        <ArrowLeft aria-hidden size={17} /> Explore
      </Link>
      <header className="mt-2 border-line border-b pb-5">
        <h1 className="text-3xl">{restaurant.name}</h1>
        <p className="numeric mt-1.5 text-ink-soft">
          {restaurant.cuisine} · rated {restaurant.rating} · open {restaurant.open_hours} ·{" "}
          {restaurant.travel_minutes} min away
        </p>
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
        ? list(orderable)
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
          {showBlocked && list(blocked)}
        </section>
      )}
      <PhotoNote />
    </div>
  );
}
