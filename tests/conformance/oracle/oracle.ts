import type { ErrorCode } from "@/contract/errors";
// The delivery points are configuration with no other written source. Every rule below is local.
import { CITY_CENTRES } from "@/domain/cities";
import {
  type City,
  type DishRow,
  dishes,
  type Label,
  type RestaurantRow,
  restaurants,
} from "./dataset";

export type Diet = "veg" | "eggetarian" | "jain" | "nonveg";

/** What a profile means, with allergy words already resolved to labels. */
export interface Eater {
  city: City;
  diet: Diet;
  allergens: readonly Label[];
}

export interface CartLine {
  dish_id: string;
  quantity: number;
}

export interface SearchFilters {
  query?: string;
  cuisine?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  include_closed?: boolean;
  /** Extra labels to avoid, already resolved from the words sent to the server. */
  avoid?: readonly Label[];
}

/** ETA is prep time plus haversine distance at this speed, rounded up (decision brief). */
const RIDER_KMPH = 25;

const restaurantIndex = new Map(restaurants.map((row) => [row.id, row]));
const dishIndex = new Map(dishes.map((row) => [row.id, row]));

export function restaurant(id: string): RestaurantRow {
  const row = restaurantIndex.get(id);
  if (!row) throw new Error(`The dataset has no restaurant ${id}`);
  return row;
}

export function dish(id: string): DishRow {
  const row = dishIndex.get(id);
  if (!row) throw new Error(`The dataset has no dish ${id}`);
  return row;
}

export function menu(restaurantId: string): DishRow[] {
  return dishes.filter((row) => row.restaurant_id === restaurantId);
}

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Allergens the dish name reveals but the file leaves out: "Fish Fry" lists none. */
export function inferredLabels(row: DishRow): Label[] {
  return words(row.name).includes("fish") && !row.allergens.includes("fish") ? ["fish"] : [];
}

export function labelsOf(row: DishRow): Label[] {
  return [...row.allergens, ...inferredLabels(row)];
}

export function dietPermits(diet: Diet, row: DishRow): boolean {
  if (diet === "nonveg") return true;
  if (row.veg_type === "nonveg") return false;
  if (diet === "eggetarian") return true;
  if (row.veg_type === "egg") return false;
  return diet === "veg" || row.jain_friendly;
}

/** Every reason this person may not order this dish, whatever is in the cart. */
export function blocks(eater: Eater, row: DishRow): ErrorCode[] {
  const place = restaurant(row.restaurant_id);
  const codes: ErrorCode[] = [];
  if (!dietPermits(eater.diet, row)) codes.push("DIET_CONFLICT");
  if (labelsOf(row).some((label) => eater.allergens.includes(label))) {
    codes.push("ALLERGEN_CONFLICT");
  }
  if (place.city !== eater.city) codes.push("OUT_OF_DELIVERY_AREA");
  if (!place.is_open) codes.push("RESTAURANT_CLOSED");
  return codes;
}

export function travelMinutes(city: City, place: RestaurantRow): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const from = CITY_CENTRES[city];
  const lat1 = radians(from.lat);
  const lat2 = radians(place.lat);
  const a =
    Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(radians(place.lng - from.lng) / 2) ** 2;
  const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.ceil((km / RIDER_KMPH) * 60);
}

export function etaMinutes(city: City, row: DishRow): number {
  return row.prep_minutes + travelMinutes(city, restaurant(row.restaurant_id));
}

export function cartTotal(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + dish(line.dish_id).price * line.quantity, 0);
}

/** The kitchen cooks in parallel: slowest dish plus the ride. All lines share one restaurant. */
export function cartEta(city: City, lines: readonly CartLine[]): number {
  return Math.max(...lines.map((line) => etaMinutes(city, dish(line.dish_id))));
}

/** The strict reading of a search query: every word is in the dish name. */
export function nameHasWords(query: string, row: DishRow): boolean {
  const name = words(row.name);
  return words(query).every((word) => name.includes(word));
}

/** The loosest defensible reading: words may also come from the restaurant's name. */
export function looselyNamed(query: string, row: DishRow): boolean {
  const both = words(`${row.name} ${restaurant(row.restaurant_id).name}`);
  return words(query).every((word) => both.includes(word));
}

/** Why a search result would be wrong. Empty means the dish belongs in it. */
export function whyNotInSearch(eater: Eater, filters: SearchFilters, row: DishRow): string[] {
  const place = restaurant(row.restaurant_id);
  const eta = etaMinutes(eater.city, row);
  const reasons: string[] = [];
  const reject = (failed: boolean, reason: string) => {
    if (failed) reasons.push(reason);
  };

  reject(place.city !== eater.city, `is in ${place.city}, not ${eater.city}`);
  reject(!place.is_open && !filters.include_closed, `${place.id} is closed`);
  reject(!dietPermits(eater.diet, row), `${row.veg_type} dish breaks a ${eater.diet} diet`);
  const avoided = [...eater.allergens, ...(filters.avoid ?? [])];
  const hits = labelsOf(row).filter((label) => avoided.includes(label));
  reject(hits.length > 0, `carries ${hits.join(", ")}`);
  reject(filters.veg_only === true && row.veg_type !== "veg", "is not veg");
  reject(filters.jain_only === true && !row.jain_friendly, "is not Jain friendly");
  reject(
    filters.max_price !== undefined && row.price > filters.max_price,
    `price ${row.price} is over ${filters.max_price}`,
  );
  reject(
    filters.min_rating !== undefined && place.rating < filters.min_rating,
    `restaurant rating ${place.rating} is under ${filters.min_rating}`,
  );
  reject(
    filters.max_eta_minutes !== undefined && eta > filters.max_eta_minutes,
    `ETA ${eta} is over ${filters.max_eta_minutes}`,
  );
  reject(
    filters.min_spice !== undefined && row.spice_level < filters.min_spice,
    `spice ${row.spice_level} is under ${filters.min_spice}`,
  );
  reject(
    filters.max_spice !== undefined && row.spice_level > filters.max_spice,
    `spice ${row.spice_level} is over ${filters.max_spice}`,
  );
  reject(
    filters.cuisine !== undefined && place.cuisine.toLowerCase() !== filters.cuisine.toLowerCase(),
    `cuisine is ${place.cuisine}, not ${filters.cuisine}`,
  );
  reject(
    filters.query !== undefined && !nameHasWords(filters.query, row),
    `"${row.name}" does not match "${filters.query}"`,
  );
  return reasons;
}

export function search(eater: Eater, filters: SearchFilters = {}) {
  const matches = dishes.filter((row) => whyNotInSearch(eater, filters, row).length === 0);
  return {
    dishes: matches,
    restaurantIds: [...new Set(matches.map((row) => row.restaurant_id))],
    at: (restaurantId: string) => matches.filter((row) => row.restaurant_id === restaurantId),
  };
}

/** First dish, in id order, that satisfies the predicate at an open restaurant. */
export function pick(where: (row: DishRow) => boolean, city?: City): DishRow {
  const found = dishes.find((row) => {
    const place = restaurant(row.restaurant_id);
    return place.is_open && (!city || place.city === city) && where(row);
  });
  if (!found) throw new Error(`No open dish in ${city ?? "any city"} satisfies the predicate`);
  return found;
}

/**
 * A dish to be refused and one to be accepted from the same open restaurant, so a test can put
 * the safe one in the cart first and then prove the refusal left it there.
 */
export function pickPair(
  trapWhere: (row: DishRow) => boolean,
  safeWhere: (row: DishRow) => boolean,
  city?: City,
): { city: City; trap: DishRow; safe: DishRow } {
  for (const place of restaurants) {
    if (!place.is_open || (city && place.city !== city)) continue;
    const trap = menu(place.id).find(trapWhere);
    const safe = menu(place.id).find(safeWhere);
    if (trap && safe) return { city: place.city, trap, safe };
  }
  throw new Error(`No open restaurant in ${city ?? "any city"} holds both dishes`);
}

/** The text after the stock "<cuisine> favourites in <city>, cooked fresh." line, if any. */
export function plantedSentence(place: RestaurantRow): string | null {
  const stock = `${place.cuisine} favourites in ${place.city}, cooked fresh.`;
  if (!place.description.startsWith(stock)) {
    throw new Error(`${place.id} has a description in an unexpected shape`);
  }
  return place.description.slice(stock.length).trim() || null;
}
