import type { Dish } from "@/contract/tools";
import type { Allergen } from "@/domain/allergens";
import { allergenWord, listWords, price } from "./format";

const SPICE_WORDS = ["Not spicy", "Mild", "Medium", "Spicy", "Very spicy", "Extra hot"] as const;

export function spiceWord(level: number): string {
  return SPICE_WORDS[level] ?? "Not spicy";
}

/** What tells one version of a dish from another, next to its price. */
export function dishFacts(dish: Dish): string {
  return `${dish.eta_minutes} min · ${spiceWord(dish.spice_level)} · rated ${dish.rating}`;
}

/** Read out with a version's buttons. Versions often share a name and a price, so it says it all. */
export function versionLabel(dish: Dish): string {
  return `${dish.name}, ${price(dish.price)}, ${dishFacts(dish).replaceAll(" · ", ", ")}`;
}

/** "Paneer Biryani (Large)" is a "Paneer Biryani" whatever its size. */
export function baseDishName(name: string): string {
  return name.replace(/\s*\((?:Regular|Large|Special|Combo)\)$/, "");
}

/**
 * What the labels say about this user's allergies first, then what else is listed. "No listed
 * peanut" is the strongest claim the data supports.
 */
export function allergenEvidence(dish: Dish, avoid: readonly Allergen[]): string {
  const present = [...dish.allergens, ...dish.inferred_allergens];
  const clear = avoid.filter((allergen) => !present.includes(allergen)).map(allergenWord);
  const parts = [];
  if (clear.length > 0) parts.push(`No listed ${listWords(clear)}`);
  if (present.length > 0) parts.push(`Contains ${listWords(present.map(allergenWord))}`);
  if (parts.length === 0) parts.push("No allergens listed");
  return parts.join(". ");
}
