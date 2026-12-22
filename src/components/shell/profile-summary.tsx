import { MapPin, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import type { Allergen } from "@/domain/allergens";
import type { City } from "@/domain/cities";
import type { Diet } from "@/domain/diet";
import { withReturn } from "../account/return-path";
import { allergenWord, DIET_WORDS, price } from "../food/format";

export interface ProfileFacts {
  city: City;
  area: string | null;
  diet: Diet;
  allergens: Allergen[];
  unverifiableAllergens: string[];
  budget: number | null;
  /** Goes up with every change, so a form can tell that it is out of date. */
  version: number;
}

/** The rules every search and order is held to, always in view because they always apply. */
export function ProfileSummary({
  profile,
  returnTo = "/",
}: {
  profile: ProfileFacts;
  /** Where saving a change leads. */
  returnTo?: string;
}) {
  const avoid = [...profile.allergens.map(allergenWord), ...profile.unverifiableAllergens];
  const facts = [
    DIET_WORDS[profile.diet],
    avoid.length > 0 ? `no ${avoid.join(", ")}` : null,
    profile.budget === null ? null : `up to ${price(profile.budget)}`,
  ].filter(Boolean);
  return (
    <Link
      href={withReturn("/profile", returnTo)}
      className="flex min-w-0 items-center gap-2.5 rounded-control border border-white/15 px-3 py-1.5 text-sm text-white leading-tight transition-colors hover:border-white/35 hover:bg-white/8 focus-visible:outline-canary"
    >
      <span className="min-w-0">
        <span className="flex items-center gap-1 font-semibold">
          <MapPin aria-hidden size={14} className="shrink-0" />
          <span className="truncate">{profile.area ?? profile.city}</span>
        </span>
        <span className="block max-w-56 truncate text-leaf-200 sm:max-w-80">
          {facts.join(" · ")}
        </span>
      </span>
      <SlidersHorizontal aria-hidden size={16} className="shrink-0 text-leaf-200" />
      <span className="sr-only">Change delivery and food rules</span>
    </Link>
  );
}
