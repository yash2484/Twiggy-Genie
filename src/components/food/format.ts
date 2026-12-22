import type { Allergen } from "@/domain/allergens";
import type { Diet } from "@/domain/diet";
import { formatRupees, rupeesToPaise } from "@/domain/money";

/** The API speaks rupees. Formatting goes through the domain so paise never appear by accident. */
export function price(rupees: number): string {
  return formatRupees(rupeesToPaise(rupees));
}

const ALLERGEN_WORDS: Record<Allergen, string> = {
  dairy: "dairy",
  gluten: "gluten",
  soy: "soy",
  peanut: "peanut",
  tree_nut: "tree nuts",
  egg: "egg",
  shellfish: "shellfish",
  fish: "fish",
};

export function allergenWord(allergen: Allergen): string {
  return ALLERGEN_WORDS[allergen];
}

export const DIET_WORDS: Record<Diet, string> = {
  veg: "Veg",
  eggetarian: "Veg and egg",
  jain: "Jain",
  nonveg: "Everything",
};

const clock = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

export function clockTime(iso: string): string {
  return clock.format(new Date(iso));
}

export function listWords(words: readonly string[]): string {
  return new Intl.ListFormat("en-IN", { type: "conjunction" }).format(words);
}
