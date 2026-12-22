"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { api } from "@/client/api";
import { useProfile } from "@/client/profile-context";
import { TicketDish } from "../food/dish-row";
import { MenuBody, MenuSkeleton } from "../food/menu-body";
import { Button, buttonClass } from "../ui/button";
import { Notice } from "../ui/notice";

export function Menu({ restaurantId }: { restaurantId: string }) {
  const profile = useProfile();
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

  if (isPending) return <MenuSkeleton />;

  return (
    <div className="px-4 pt-5 pb-16 sm:px-6">
      <Link
        href="/explore"
        className="-ml-2 inline-flex min-h-9 items-center gap-1.5 rounded-control px-2 font-medium text-leaf-800 hover:bg-leaf-100"
      >
        <ArrowLeft aria-hidden size={17} /> Explore
      </Link>
      <MenuBody
        restaurant={data.restaurant}
        away={`${data.restaurant.travel_minutes} min away`}
        dishes={data.dishes}
        warnings={data.warnings}
        renderDish={(dish) => (
          <TicketDish key={dish.dish_id} dish={dish} avoid={profile.allergens} />
        )}
      />
    </div>
  );
}
