/** The labels the supplied catalogue uses. */
export const LABELLED_ALLERGENS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
] as const;

/**
 * `fish` is not a catalogue label: "Fish Fry" ships with an empty allergen list. We infer it
 * from the dish name (see `inferAllergens`) so a fish allergy is still enforced.
 */
export const ALLERGENS = [...LABELLED_ALLERGENS, "fish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

/** People name foods, not labels. One word can cover several labels, and we take the wider set. */
const ALLERGEN_ALIASES: Record<string, readonly Allergen[]> = {
  milk: ["dairy"],
  lactose: ["dairy"],
  cheese: ["dairy"],
  paneer: ["dairy"],
  butter: ["dairy"],
  ghee: ["dairy"],
  curd: ["dairy"],
  wheat: ["gluten"],
  maida: ["gluten"],
  soya: ["soy"],
  soybean: ["soy"],
  groundnut: ["peanut"],
  nut: ["peanut", "tree_nut"],
  treenut: ["tree_nut"],
  cashew: ["tree_nut"],
  almond: ["tree_nut"],
  walnut: ["tree_nut"],
  pistachio: ["tree_nut"],
  prawn: ["shellfish"],
  shrimp: ["shellfish"],
  crab: ["shellfish"],
  lobster: ["shellfish"],
  crustacean: ["shellfish"],
  seafood: ["shellfish", "fish"],
};

export interface ParsedAllergens {
  /** Allergens we can enforce against dish data. */
  enforced: Allergen[];
  /** Words we do not recognise. The catalogue cannot confirm or rule these out. */
  unverifiable: string[];
}

function resolve(word: string): readonly Allergen[] | null {
  const key = word
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  for (const candidate of [key, key.replace(/s$/, ""), key.replace(/_/g, "").replace(/s$/, "")]) {
    const label = ALLERGENS.find((allergen) => allergen === candidate);
    if (label) return [label];
    const alias = ALLERGEN_ALIASES[candidate];
    if (alias) return alias;
  }
  return null;
}

export function parseAllergens(words: readonly string[]): ParsedAllergens {
  const enforced = new Set<Allergen>();
  const unverifiable = new Set<string>();
  for (const word of words) {
    if (!word.trim()) continue;
    const resolved = resolve(word);
    if (resolved) for (const allergen of resolved) enforced.add(allergen);
    else unverifiable.add(word.trim().toLowerCase());
  }
  return { enforced: [...enforced].sort(), unverifiable: [...unverifiable].sort() };
}

/** Allergens the dish name makes obvious but the supplied labels omit. */
export function inferAllergens(dishName: string, listed: readonly string[]): Allergen[] {
  return /\bfish\b/i.test(dishName) && !listed.includes("fish") ? ["fish"] : [];
}
