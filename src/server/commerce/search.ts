import type { ToolArgs, ToolOutput } from "@/contract/tools";
import { parseAllergens } from "@/domain/allergens";
import { etaMinutes, travelMinutes } from "@/domain/eta";
import { paiseToRupees } from "@/domain/money";
import { requireProfile } from "../identity/profiles";
import { type CatalogueEntry, catalogueIn } from "./catalogue";
import type { CommerceContext } from "./context";
import { checkEligibility, type Limits, narrowestDiet, type Violation } from "./eligibility";
import { toDish, toRestaurant } from "./projection";
import { matchesWord, queryWords } from "./query-words";
import { allergenWarnings } from "./warnings";

type SearchArgs = ToolArgs<"search_restaurants">;
type SearchResult = ToolOutput<"search_restaurants">;
type Exclusion = keyof SearchResult["excluded"];
type Sort = NonNullable<SearchArgs["sort"]>;

const DEFAULT_RESTAURANTS = 8;
const DISHES_PER_RESTAURANT = 5;

interface Match extends CatalogueEntry {
  travel: number;
  eta: number;
  violations: Violation[];
  /** How many of the searched words are in the dish's own name, not just the restaurant's. */
  wordsInName: number;
}

export async function searchRestaurants(
  ctx: CommerceContext,
  args: SearchArgs,
): Promise<SearchResult> {
  const profile = await requireProfile(ctx.db, ctx.userId);
  const extra = parseAllergens(args.exclude_allergens ?? []);
  const limits = {
    city: profile.city,
    diet: narrowestDiet(
      profile.diet,
      ...(args.veg_only ? (["veg"] as const) : []),
      ...(args.jain_only ? (["jain"] as const) : []),
    ),
    allergens: [...new Set([...profile.allergens, ...extra.enforced])].sort(),
  } satisfies Limits;

  const words = queryWords(args.query ?? "");
  const cuisineWords = queryWords(args.cuisine ?? "");
  const excluded: Record<Exclusion, number> = {
    closed: 0,
    diet: 0,
    allergen: 0,
    price: 0,
    eta: 0,
    other_filters: 0,
  };
  const matches: Match[] = [];

  for (const entry of await catalogueIn(ctx.db, profile.city)) {
    const { dish, restaurant } = entry;
    // The cuisine counts as part of the words. "Chinese, but no soy" should report the Chinese
    // dishes that soy removed, not every dish in the city that is not Chinese.
    if (!cuisineWords.every((word) => matchesWord(word, restaurant.cuisine))) continue;
    const text = `${dish.name} ${restaurant.name} ${restaurant.cuisine}`;
    if (!words.every((word) => matchesWord(word, text))) continue;

    const travel = travelMinutes(restaurant, profile);
    const match = {
      ...entry,
      travel,
      eta: etaMinutes([dish.prepMinutes], travel),
      violations: checkEligibility({ limits, restaurant, dishes: [dish] }),
      wordsInName: words.filter((word) => matchesWord(word, dish.name)).length,
    };
    const exclusion = firstExclusion(match, args);
    if (exclusion) excluded[exclusion] += 1;
    else matches.push(match);
  }

  const groups = groupByRestaurant(matches, args.sort ?? "best_match");
  return {
    city: profile.city,
    restaurants: groups.slice(0, args.limit ?? DEFAULT_RESTAURANTS).map(({ first, all }) => ({
      ...toRestaurant(first.restaurant, profile),
      match_count: all.length,
      dishes: all
        .slice(0, DISHES_PER_RESTAURANT)
        .map((match) => toDish(match.dish, match.travel, match.violations)),
    })),
    total_restaurants: groups.length,
    total_dishes: matches.length,
    applied: { diet: limits.diet, allergens: limits.allergens },
    excluded,
    warnings: allergenWarnings([...profile.unverifiableAllergens, ...extra.unverifiable]),
  };
}

/** Rules run in the order the contract lists the counters. */
function firstExclusion(match: Match, args: SearchArgs): Exclusion | null {
  const { dish, restaurant } = match;
  const broke = (code: Violation["code"]) => match.violations.some((v) => v.code === code);

  if (broke("RESTAURANT_CLOSED") && !args.include_closed) return "closed";
  if (broke("DIET_CONFLICT")) return "diet";
  if (broke("ALLERGEN_CONFLICT")) return "allergen";
  if (args.max_price !== undefined && paiseToRupees(dish.pricePaise) > args.max_price) {
    return "price";
  }
  if (args.max_eta_minutes !== undefined && match.eta > args.max_eta_minutes) return "eta";
  const passesOthers =
    restaurant.rating >= (args.min_rating ?? 0) &&
    dish.spiceLevel >= (args.min_spice ?? 0) &&
    dish.spiceLevel <= (args.max_spice ?? 5);
  return passesOthers ? null : "other_filters";
}

type SortKey = (match: Match) => number | string;

/**
 * Restaurants are ranked by their first dish. `best_match` puts dishes that carry the searched
 * words in their own name first, then the better rated, then the faster. Ids break every tie,
 * so the same search always gives the same order.
 */
const SORT_KEYS: Record<Sort, { dish: SortKey[]; restaurant: SortKey[] }> = {
  best_match: {
    dish: [(m) => -m.wordsInName, (m) => -m.dish.rating, (m) => m.eta],
    restaurant: [(m) => -m.wordsInName, (m) => -m.restaurant.rating, (m) => m.eta],
  },
  price: { dish: [(m) => m.dish.pricePaise], restaurant: [(m) => m.dish.pricePaise] },
  eta: { dish: [(m) => m.eta], restaurant: [(m) => m.eta] },
  rating: { dish: [(m) => -m.dish.rating], restaurant: [(m) => -m.restaurant.rating] },
};

function groupByRestaurant(matches: Match[], sort: Sort): { first: Match; all: Match[] }[] {
  const keys = SORT_KEYS[sort];
  const byDish = compareBy([...keys.dish, (m) => m.dish.id]);
  const byRestaurant = compareBy([
    (m) => (m.restaurant.isOpen ? 0 : 1),
    ...keys.restaurant,
    (m) => m.restaurant.id,
  ]);
  const groups = new Map<string, { first: Match; all: Match[] }>();
  for (const match of matches.toSorted(byDish)) {
    const group = groups.get(match.restaurant.id);
    if (group) group.all.push(match);
    else groups.set(match.restaurant.id, { first: match, all: [match] });
  }
  return [...groups.values()].sort((a, b) => byRestaurant(a.first, b.first));
}

function compareBy(keys: SortKey[]) {
  return (a: Match, b: Match): number => {
    for (const key of keys) {
      const [left, right] = [key(a), key(b)];
      if (left < right) return -1;
      if (left > right) return 1;
    }
    return 0;
  };
}
