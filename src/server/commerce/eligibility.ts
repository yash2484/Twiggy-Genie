import { CommerceError, type ErrorDetails } from "@/contract/errors";
import type { Issue } from "@/contract/tools";
import type { Allergen } from "@/domain/allergens";
import type { City } from "@/domain/cities";
import { type Diet, dietAllows } from "@/domain/diet";
import type { DishRow, RestaurantRow } from "./catalogue";

/** A contract issue plus the facts behind it, so a refusal can explain itself. */
export interface Violation extends Issue {
  details: ErrorDetails;
}

/** What this user can be served. A profile fits this shape as it is. */
export interface Limits {
  city: City;
  diet: Diet;
  allergens: readonly Allergen[];
}

type JudgedDish = Pick<
  DishRow,
  "id" | "name" | "vegType" | "jainFriendly" | "allergens" | "inferredAllergens"
>;

interface EligibilityInput {
  limits: Limits;
  restaurant: Pick<RestaurantRow, "id" | "name" | "city" | "isOpen" | "openHours">;
  dishes: readonly JudgedDish[];
}

/**
 * The only place that decides whether someone may order a dish. Search, menu, cart edits,
 * preview and placement all call it, so they cannot disagree. Restaurant problems come first
 * and appear once, with a null dish_id.
 */
export function checkEligibility({ limits, restaurant, dishes }: EligibilityInput): Violation[] {
  const violations: Violation[] = [];

  if (!restaurant.isOpen) {
    violations.push({
      code: "RESTAURANT_CLOSED",
      message: `${restaurant.name} is closed and is not taking orders.`,
      dish_id: null,
      details: {
        restaurant_id: restaurant.id,
        restaurant_name: restaurant.name,
        open_hours: restaurant.openHours,
      },
    });
  }
  if (restaurant.city !== limits.city) {
    violations.push({
      code: "OUT_OF_DELIVERY_AREA",
      message: `${restaurant.name} is in ${restaurant.city} and does not deliver to ${limits.city}.`,
      dish_id: null,
      details: {
        restaurant_id: restaurant.id,
        restaurant_city: restaurant.city,
        delivery_city: limits.city,
      },
    });
  }

  return [...violations, ...dishes.flatMap((dish) => foodViolations(limits, dish))];
}

/** Whether one person can eat one dish, whoever pays for it and wherever it goes. */
export function foodViolations(
  { diet, allergens }: Pick<Limits, "diet" | "allergens">,
  dish: JudgedDish,
): Violation[] {
  const violations: Violation[] = [];
  if (!dietAllows(diet, dish)) {
    violations.push({
      code: "DIET_CONFLICT",
      message: `${dish.name} ${dietProblem(dish)}, so it does not match the ${diet} diet.`,
      dish_id: dish.id,
      details: {
        dish_id: dish.id,
        dish_name: dish.name,
        diet,
        veg_type: dish.vegType,
        jain_friendly: dish.jainFriendly,
      },
    });
  }
  const listed = dish.allergens.filter((allergen) => allergens.includes(allergen));
  const inferred = dish.inferredAllergens.filter((allergen) => allergens.includes(allergen));
  if (listed.length + inferred.length > 0) {
    violations.push({
      code: "ALLERGEN_CONFLICT",
      message: allergenProblem(dish.name, listed, inferred),
      dish_id: dish.id,
      details: {
        dish_id: dish.id,
        dish_name: dish.name,
        allergens: [...listed, ...inferred],
      },
    });
  }
  return violations;
}

function dietProblem(dish: Pick<DishRow, "vegType">): string {
  if (dish.vegType === "nonveg") return "is not vegetarian";
  return dish.vegType === "egg" ? "contains egg" : "is not marked Jain friendly";
}

function allergenProblem(name: string, listed: Allergen[], inferred: Allergen[]): string {
  const reasons = [
    listed.length > 0 ? `lists ${allergenNames(listed)}` : null,
    inferred.length > 0 ? `appears to contain ${allergenNames(inferred)}, going by its name` : null,
  ].filter((reason) => reason !== null);
  return `${name} ${reasons.join(" and ")}. That is on the list to avoid.`;
}

export function allergenNames(allergens: readonly string[]): string {
  return allergens.map((allergen) => allergen.replace("_", " ")).join(", ");
}

/** Each diet allows strictly less than the one after it. */
const NARROWEST_FIRST: readonly Diet[] = ["jain", "veg", "eggetarian", "nonveg"];

/** A request can tighten the profile's diet. Combining them this way means it can never loosen it. */
export function narrowestDiet(...diets: Diet[]): Diet {
  return NARROWEST_FIRST.find((diet) => diets.includes(diet)) ?? "jain";
}

/** Leads with the first problem and mentions the rest, so one retry can fix them all. */
export function refusal(violations: readonly Violation[]): CommerceError {
  const [first] = violations;
  if (!first) throw new Error("A refusal needs at least one violation");
  return new CommerceError(first.code, violations.map(({ message }) => message).join(" "), {
    ...first.details,
    codes: [...new Set(violations.map(({ code }) => code))],
  });
}

export function toIssue({ code, message, dish_id }: Violation): Issue {
  return { code, message, dish_id };
}
