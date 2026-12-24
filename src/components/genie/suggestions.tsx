"use client";

import Link from "next/link";
import { useProfile } from "@/client/profile-context";
import type { SuggestedDish } from "@/contract/chat";
import { AddControl, RefusalNote, useAddDish, useTicketList } from "../food/add-control";
import { DishPhoto } from "../food/dish-photo";
import { price } from "../food/format";
import { PhotoNote } from "../food/photo-note";
import { VegMark } from "../food/veg-mark";
import { allergenEvidence, spiceWord } from "../food/words";

/** Dishes Genie mentioned. The facts come from the tool result, not from what Genie wrote. */
export function Suggestions({
  dishes,
  photoNote,
}: {
  dishes: SuggestedDish[];
  photoNote: boolean;
}) {
  return (
    <div>
      <ul className="divide-y divide-line border-line border-y">
        {dishes.map((dish) => (
          <Suggestion key={dish.dish_id} dish={dish} />
        ))}
      </ul>
      {photoNote && <PhotoNote className="mt-2.5" />}
    </div>
  );
}

function Suggestion({ dish }: { dish: SuggestedDish }) {
  const add = useAddDish(useTicketList(), dish.dish_id);
  const { allergens } = useProfile();
  const [blocked] = dish.blocked_reasons;
  return (
    <li className="py-3.5">
      <div className="flex items-center gap-3.5">
        <DishPhoto name={dish.name} muted={!dish.orderable} className="size-16 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <VegMark type={dish.veg_type} className="mt-0.5" />
            <h3 className="font-semibold text-base leading-tight tracking-normal">{dish.name}</h3>
          </div>
          <p className="mt-1 text-sm leading-snug">
            <span className="numeric font-semibold">{price(dish.price)}</span>
            <span className="numeric text-ink-soft">
              {" · "}
              {dish.eta_minutes} min · {spiceWord(dish.spice_level)} · from{" "}
            </span>
            <Link
              href={`/explore/${dish.restaurant_id}`}
              className="text-leaf-800 underline decoration-leaf-700/40 underline-offset-[3px] hover:decoration-leaf-700"
            >
              {dish.restaurant_name}
            </Link>
          </p>
          <p className="mt-0.5 text-sm leading-snug">
            {blocked ? (
              <span className="text-danger">{blocked.message}</span>
            ) : (
              <span className="text-ink-soft">{allergenEvidence(dish, allergens)}</span>
            )}
          </p>
        </div>
        {dish.orderable && <AddControl itemName={dish.name} state={add} />}
      </div>
      <RefusalNote state={add} />
    </li>
  );
}
