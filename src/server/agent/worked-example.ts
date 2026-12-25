import type { ToolInput, ToolOutput } from "@/contract/tools";
import type { WorkedExample } from "@/contract/worked-example";
import type { Allergen } from "@/domain/allergens";
import type { Diet } from "@/domain/diet";
import { formatRupees, paiseToRupees, rupeesToPaise } from "@/domain/money";
import { type CommerceContext, callTool } from "../commerce";
import { allergenNames } from "../commerce/eligibility";
import { logUnexpected } from "../errors";
import type { Profile } from "../identity/profiles";

type Search = ToolInput<"search_restaurants">;
type Result = ToolOutput<"search_restaurants">;

/** A starter whose every promise is in `search`, so that a dish it finds keeps all of them. */
export interface ExampleQuestion {
  question: string;
  search: Search;
}

/**
 * Runs the search Genie would run and shows the work, with no model and nothing written. It is an
 * extra on the start screen, so a failure means no example and never a broken page.
 */
export async function workedExample(
  ctx: CommerceContext,
  { question, search }: ExampleQuestion,
  { budgetPaise }: Pick<Profile, "budgetPaise">,
): Promise<WorkedExample | null> {
  try {
    const budget = budgetPaise === null ? null : paiseToRupees(budgetPaise);
    // The search itself does not know the limit on the profile. The ticket would refuse the dish.
    const limits = [search.max_price, budget].filter((limit) => limit != null);
    const args = limits.length > 0 ? { ...search, max_price: Math.min(...limits) } : search;
    return exampleFrom(question, args, await callTool("search_restaurants", ctx, args), budget);
  } catch (error) {
    logUnexpected("the worked example", error);
    return null;
  }
}

export function exampleFrom(
  question: string,
  search: Search,
  result: Result,
  budget: number | null,
): WorkedExample | null {
  const [restaurant] = result.restaurants;
  const dish = restaurant?.dishes[0];
  if (!dish) return null;
  return {
    question,
    checks: checksOf(search, result, budget),
    restaurant: restaurant.name,
    minutes: dish.eta_minutes,
    item: {
      dish_id: dish.dish_id,
      name: dish.name,
      quantity: 1,
      unit_price: dish.price,
      line_total: dish.price,
      veg_type: dish.veg_type,
      allergens: dish.allergens,
    },
    warnings: result.warnings,
  };
}

const MOST_LINES = 4;
const anyOf = new Intl.ListFormat("en-IN", { type: "disjunction" });

/**
 * The search counts each dish once, under the first rule it broke. When the rules do not all get a
 * line of their own, the last ones share one, so that no left-out dish goes unmentioned.
 */
function checksOf(search: Search, result: Result, budget: number | null): string[] {
  const { applied, excluded } = result;
  const reasons = [
    { n: excluded.allergen, why: allergenWords(applied.allergens, excluded.allergen) },
    { n: excluded.diet, why: dietWords(applied.diet, excluded.diet) },
    { n: excluded.price, why: priceWords(search.max_price, budget) },
    { n: excluded.eta, why: [`over ${search.max_eta_minutes} minutes away`] },
    { n: excluded.other_filters, why: otherWords(search, excluded.other_filters) },
    {
      n: excluded.closed,
      why: [excluded.closed === 1 ? "at a closed restaurant" : "at closed restaurants"],
    },
  ].filter(({ n }) => n > 0);

  const own = MOST_LINES - 1;
  const shared = reasons.length > own ? reasons.splice(own - 1) : [];
  if (shared.length > 0) {
    reasons.push({
      n: shared.reduce((sum, { n }) => sum + n, 0),
      why: shared.flatMap(({ why }) => why),
    });
  }

  const total = result.total_dishes;
  const lines = [
    ...reasons.map(({ n, why }) => ({ verb: "Left out", n, rest: anyOf.format(why) })),
    { verb: "Found", n: total, rest: total === 1 ? "that fits" : "that fit" },
  ];
  // "Dishes" once is enough. "More" because a dish that breaks two rules is only counted under one.
  return lines.map(({ verb, n, rest }, index) => {
    const what = index === 0 ? (n === 1 ? "dish" : "dishes") : verb === "Left out" && "more";
    return [verb, n, what, rest].filter(Boolean).join(" ");
  });
}

/** Only what the labels say. Fish has no label, and that rule goes by the dish's name. */
function allergenWords(allergens: readonly Allergen[], n: number): string[] {
  const labelled = allergens.filter((allergen) => allergen !== "fish");
  const byName = labelled.length < allergens.length;
  if (labelled.length === 0) return ["with fish in the name"];
  const named =
    labelled.length > 3
      ? "something you avoid"
      : anyOf.format(labelled.map((allergen) => allergenNames([allergen])));
  const lists = `that ${n === 1 ? "lists" : "list"} ${named}`;
  return [byName ? `${lists} or ${n === 1 ? "has" : "have"} fish in the name` : lists];
}

const OUTSIDE: Record<Diet, string> = {
  veg: "not veg",
  jain: "not marked Jain friendly",
  eggetarian: "non-veg",
  nonveg: "outside your diet",
};

const dietWords = (diet: Diet, n: number) => [`that ${n === 1 ? "is" : "are"} ${OUTSIDE[diet]}`];

function priceWords(limit: number | undefined, budget: number | null): string[] {
  if (limit === undefined) return [];
  const amount = formatRupees(rupeesToPaise(limit));
  return [limit === budget ? `over your ${amount} limit` : `over ${amount}`];
}

function otherWords({ min_spice, max_spice, min_rating }: Search, n: number): string[] {
  return [
    min_spice !== undefined && "not spicy enough",
    max_spice !== undefined && "too spicy",
    min_rating !== undefined &&
      `at ${n === 1 ? "a restaurant" : "restaurants"} rated under ${min_rating}`,
  ].filter((words) => words !== false);
}
