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
 * People name foods, not labels, in English and Hindi and in either script. Names of two words are
 * joined here, so "pine nut" is "pinenut".
 */
const FOODS: Record<Allergen, string> = {
  dairy: `
    milk lactose casein whey cheese paneer butter ghee curd yogurt yoghurt cream icecream buttermilk
    mozzarella cheddar parmesan custard makhan dahi malai khoya khoa mawa lassi chaas raita doodh dudh
    दूध दही पनीर घी मक्खन मलाई खोया मावा छाछ लस्सी रायता चीज़ चीज`,
  gluten: `
    wheat maida atta suji sooji rava semolina barley rye seitan bread pasta noodle couscous coeliac
    celiac roti chapati naan paratha pav
    गेहूँ गेहूं मैदा आटा सूजी रवा जौ ब्रेड रोटी नान ग्लूटेन`,
  soy: "soya soybean soyabean tofu tempeh edamame miso सोया सोयाबीन",
  peanut: `
    groundnut peanutbutter moongphali mungphali moongfali mungfali singdana
    मूंगफली मूँगफली`,
  tree_nut: `
    treenut cashew cashewnut almond walnut pistachio pista hazelnut filbert pecan macadamia pinenut
    brazilnut chestnut dryfruit kaju badam akhrot
    काजू बादाम अखरोट पिस्ता मेवा मेवे मेवों`,
  egg: "anda ande mayonnaise mayo albumen albumin अंडा अंडे अण्डा अण्डे",
  shellfish: `
    prawn shrimp crab lobster crayfish crawfish crustacean mollusc mollusk squid calamari octopus
    scallop clam mussel oyster jhinga jheenga kekda
    झींगा झींगे केकड़ा केकड़े`,
  fish: `
    salmon tuna sardine anchovy cod mackerel trout tilapia basa catfish pomfret rohu hilsa surmai
    machli machhli
    मछली`,
};

/** Hindi vowel signs are marks (\p{M}), and one letter can be written as one code point or two. */
export function wordsOf(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

/** A map, because a plain object also answers to words like "constructor". */
const ALLERGEN_ALIASES = new Map<string, readonly Allergen[]>([
  ...ALLERGENS.flatMap((allergen) =>
    wordsOf(FOODS[allergen]).map((food) => [food, [allergen]] as const),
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
  wordsOf(
    "a all allergen allergens allergic allergies allergy also and any anything as disease etc food foods flour have i im in including intolerance intolerant items kind kinds like my no of or other products severe severely such the to type types with",
  ),
);

/**
 * Reads "dairy products" or "peanut butter and eggs" by taking the longest name at each place.
 * `unread` holds the words left over, such as "coconut" in "coconut milk".
 */
function read(phrase: string): { found: Allergen[]; unread: string[] } {
  const words = wordsOf(phrase);
  const found: Allergen[] = [];
  const unread: string[] = [];
  for (let at = 0; at < words.length; ) {
    const pair = at + 1 < words.length ? resolve(`${words[at]}_${words[at + 1]}`) : null;
    const word = words[at] ?? "";
    const known = pair ?? resolve(word);
    if (known) found.push(...known);
    else if (!FILLER.has(word)) unread.push(word);
    at += pair ? 2 : 1;
  }
  return { found, unread };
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
    const { found, unread } = read(word);
    for (const allergen of found) enforced.add(allergen);
    if (found.length === 0 || unread.length > 0) unverifiable.add(word.trim().toLowerCase());
  }
  return { enforced: [...enforced].sort(), unverifiable: [...unverifiable].sort() };
}

/**
 * Whether a profile already guards against everything a phrase names, perhaps saved in other words.
 * "Tree nuts (almonds and cashews)" is held once "tree nuts" is, "kiwi and mango" once both are.
 */
export function holdsAllergy(
  profile: { allergens: readonly string[]; unverifiableAllergens: readonly string[] },
  phrase: string,
): boolean {
  const { found, unread } = read(phrase);
  if (!found.every((allergen) => profile.allergens.includes(allergen))) return false;
  const words = wordsOf(phrase);
  const unlisted = profile.unverifiableAllergens;
  if (words.length === 0) return unlisted.includes(phrase.trim());
  // Only a name that is part of this phrase counts: "star anise" says nothing about "star fruit".
  const names = unlisted.map(wordsOf).filter((name) => name.every((word) => words.includes(word)));
  const toCheck = found.length === 0 && unread.length === 0 ? words : unread;
  return toCheck.every((word) => names.flat().includes(word));
}

/** Allergens the dish name makes obvious but the supplied labels omit. */
export function inferAllergens(dishName: string, listed: readonly string[]): Allergen[] {
  return /\bfish\b/i.test(dishName) && !listed.includes("fish") ? ["fish"] : [];
}
