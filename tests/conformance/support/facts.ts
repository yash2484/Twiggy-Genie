import { expect } from "vitest";
import type { Dish } from "@/contract/tools";
import type { City } from "../oracle/dataset";
import { dish, etaMinutes, inferredLabels, restaurant, travelMinutes } from "../oracle/oracle";

/** The restaurant as any tool must describe it to someone in `city`. No description, ever. */
export function restaurantFacts(city: City, id: string) {
  const row = restaurant(id);
  return {
    restaurant_id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    rating: row.rating,
    price_band: row.price_band,
    open_hours: row.open_hours,
    is_open: row.is_open,
    travel_minutes: travelMinutes(city, row),
  };
}

export function expectDishToMatchDataset(city: City, shown: Dish): void {
  const row = dish(shown.dish_id);
  expect(shown, row.id).toMatchObject({
    dish_id: row.id,
    name: row.name,
    price: row.price,
    veg_type: row.veg_type,
    jain_friendly: row.jain_friendly,
    spice_level: row.spice_level,
    prep_minutes: row.prep_minutes,
    eta_minutes: etaMinutes(city, row),
    rating: row.rating,
  });
  expect([...shown.allergens].sort(), `${row.id} allergens`).toEqual([...row.allergens].sort());
  expect(shown.inferred_allergens, `${row.id} inferred`).toEqual(inferredLabels(row));
}
