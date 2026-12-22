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

/**
 * People name foods, not labels. Names of two words are joined here, so "pine nut" is "pinenut".
 */
const FOODS: Record<Allergen, string> = {
  dairy:
    "milk lactose casein whey cheese paneer butter ghee makhan curd dahi yogurt yoghurt cream icecream malai khoya khoa mawa lassi buttermilk chaas doodh",
  gluten: "wheat maida atta suji sooji rava semolina barley rye seitan bread",
  soy: "soya soybean soyabean tofu tempeh edamame miso",
  peanut: "groundnut peanutbutter moongphali mungfali singdana",
  tree_nut:
    "treenut cashew cashewnut almond walnut pistachio pista hazelnut pecan macadamia pinenut brazilnut chestnut kaju badam akhrot dryfruit",
  egg: "anda mayonnaise mayo albumen",
  shellfish:
    "prawn shrimp crab lobster crayfish crustacean mollusc mollusk squid calamari octopus scallop clam mussel oyster jhinga",
  fish: "salmon tuna sardine anchovy cod mackerel trout tilapia basa pomfret rohu hilsa surmai machli",
};

/** A map, because a plain object also answers to words like "constructor". */
const ALLERGEN_ALIASES = new Map<string, readonly Allergen[]>([
  ...ALLERGENS.flatMap((allergen) =>
    FOODS[allergen].split(" ").map((food) => [food, [allergen]] as const),
  ),
  // One word can cover several labels, and we take the wider set.
  ["nut", ["peanut", "tree_nut"]],
  ["seafood", ["shellfish", "fish"]],
]);

export interface ParsedAllergens {
  /** Allergens we can enforce against dish data. */
  enforced: Allergen[];
  /** Words we do not recognise. The catalogue cannot confirm or rule these out. */
  unverifiable: string[];
}

/** Words around an allergen that do not name another food. */
const FILLER = new Set(
  "a all allergic allergies allergy and any anything food foods flour i im in items like my no of or products the to with".split(
    " ",
  ),
);

/**
 * Reads "dairy products" or "peanut butter and eggs" by taking the longest name at each place.
 * `complete` is false when a word is left over, such as "coconut" in "coconut milk".
 */
function read(phrase: string): { found: Allergen[]; complete: boolean } {
  const words = phrase
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const found: Allergen[] = [];
  let complete = true;
  for (let at = 0; at < words.length; ) {
    const pair = at + 1 < words.length ? resolve(`${words[at]}_${words[at + 1]}`) : null;
    const known = pair ?? resolve(words[at] ?? "");
    if (known) found.push(...known);
    else if (!FILLER.has(words[at] ?? "")) complete = false;
    at += pair ? 2 : 1;
  }
  return { found, complete };
}

function resolve(key: string): readonly Allergen[] | null {
  const joined = key.replace(/_/g, "");
  const singular = [/s$/, /es$/].map((ending) => joined.replace(ending, ""));
  for (const candidate of [key, joined, ...singular, joined.replace(/ies$/, "y")]) {
    const label = ALLERGENS.find((allergen) => allergen === candidate);
    const known = label ? [label] : ALLERGEN_ALIASES.get(candidate);
    if (known) return known;
  }
  return null;
}

export function parseAllergens(words: readonly string[]): ParsedAllergens {
  const enforced = new Set<Allergen>();
  const unverifiable = new Set<string>();
  for (const word of words) {
    if (!word.trim()) continue;
    const { found, complete } = read(word);
    for (const allergen of found) enforced.add(allergen);
    if (found.length === 0 || !complete) unverifiable.add(word.trim().toLowerCase());
  }
  return { enforced: [...enforced].sort(), unverifiable: [...unverifiable].sort() };
}

/** Allergens the dish name makes obvious but the supplied labels omit. */
export function inferAllergens(dishName: string, listed: readonly string[]): Allergen[] {
  return /\bfish\b/i.test(dishName) && !listed.includes("fish") ? ["fish"] : [];
}
