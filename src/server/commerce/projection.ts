import type { Dish, Restaurant } from "@/contract/tools";
import { type Coordinates, etaMinutes, travelMinutes } from "@/domain/eta";
import { paiseToRupees } from "@/domain/money";
import type { DishRow, RestaurantRow } from "./catalogue";
import { toIssue, type Violation } from "./eligibility";

/** Rows become contract shapes here, field by field, so a new column cannot leak by accident. */

export function toRestaurant(row: RestaurantRow, deliverTo: Coordinates): Restaurant {
  return {
    restaurant_id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    rating: row.rating,
    price_band: row.priceBand,
    open_hours: row.openHours,
    is_open: row.isOpen,
    travel_minutes: travelMinutes(row, deliverTo),
  };
}

export function toDish(row: DishRow, travel: number, violations: readonly Violation[]): Dish {
  return {
    dish_id: row.id,
    name: row.name,
    price: paiseToRupees(row.pricePaise),
    veg_type: row.vegType,
    jain_friendly: row.jainFriendly,
    spice_level: row.spiceLevel,
    allergens: row.allergens,
    inferred_allergens: row.inferredAllergens,
    prep_minutes: row.prepMinutes,
    eta_minutes: etaMinutes([row.prepMinutes], travel),
    rating: row.rating,
    orderable: violations.length === 0,
    blocked_reasons: violations.map(toIssue),
  };
}
