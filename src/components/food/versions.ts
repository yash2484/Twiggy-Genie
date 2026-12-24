import type { Dish } from "@/contract/tools";
import { price } from "./format";
import { baseDishName } from "./words";

/** One dish and every way the kitchen lists it: other sizes, prices, spice levels and times. */
export interface DishVersions {
  /** The dish without a size, e.g. "Medu Vada". */
  name: string;
  /** The first leads: it is the one a card shows until the reader chooses another. */
  versions: readonly [Dish, ...Dish[]];
}

/**
 * Versions share a card only when their diet and allergen facts are the same, so what one label
 * says is true of all of them.
 */
function sameDish(dish: Dish): string {
  return JSON.stringify([
    baseDishName(dish.name),
    dish.veg_type,
    dish.jain_friendly,
    dish.allergens.toSorted(),
    dish.inferred_allergens.toSorted(),
    dish.orderable,
    dish.blocked_reasons.map((reason) => reason.code).toSorted(),
  ]);
}

/** Keeps the order it is given, both of the dishes and of the versions within each. */
export function groupVersions(dishes: readonly Dish[]): DishVersions[] {
  const groups = new Map<string, [Dish, ...Dish[]]>();
  for (const dish of dishes) {
    const key = sameDish(dish);
    const versions = groups.get(key);
    if (versions) versions.push(dish);
    else groups.set(key, [dish]);
  }
  return [...groups.values()].map((versions) => ({
    name: baseDishName(versions[0].name),
    versions,
  }));
}

/** Follows "4 versions" on a card. */
export function priceRange({ versions }: DishVersions): string {
  const prices = versions.map((dish) => dish.price);
  const lowest = Math.min(...prices);
  return `${lowest === Math.max(...prices) ? ", all" : " from"} ${price(lowest)}`;
}

/** The order search uses for "best match". A menu arrives in no order a reader could use. */
export function topRatedFirst(dishes: readonly Dish[]): Dish[] {
  return dishes.toSorted((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
}
