import { asc, eq } from "drizzle-orm";
import { CommerceError } from "@/contract/errors";
import type { City } from "@/domain/cities";
import type { DbExecutor } from "../db/client";
import { dishes, restaurants } from "../db/schema";

/**
 * Every restaurant read in the commerce service goes through this list. `untrusted_description`
 * is missing on purpose: some rows carry injected instructions (ADR 5).
 */
export const restaurantColumns = {
  id: restaurants.id,
  name: restaurants.name,
  city: restaurants.city,
  cuisine: restaurants.cuisine,
  lat: restaurants.lat,
  lng: restaurants.lng,
  rating: restaurants.rating,
  openHours: restaurants.openHours,
  isOpen: restaurants.isOpen,
  priceBand: restaurants.priceBand,
};

export type RestaurantRow = Omit<typeof restaurants.$inferSelect, "untrustedDescription">;
export type DishRow = typeof dishes.$inferSelect;

export interface CatalogueEntry {
  restaurant: RestaurantRow;
  dish: DishRow;
}

export async function requireRestaurant(db: DbExecutor, id: string): Promise<RestaurantRow> {
  const [row] = await db.select(restaurantColumns).from(restaurants).where(eq(restaurants.id, id));
  if (!row) {
    throw new CommerceError(
      "RESTAURANT_NOT_FOUND",
      `There is no restaurant with id ${id}. Search to find valid ids.`,
      { restaurant_id: id },
    );
  }
  return row;
}

export async function requireDish(db: DbExecutor, id: string): Promise<CatalogueEntry> {
  const [row] = await db
    .select({ dish: dishes, restaurant: restaurantColumns })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(dishes.id, id));
  if (!row) {
    throw new CommerceError(
      "DISH_NOT_FOUND",
      `There is no dish with id ${id}. Use a dish_id from a search or a menu.`,
      { dish_id: id },
    );
  }
  return row;
}

export function dishesAt(db: DbExecutor, restaurantId: string): Promise<DishRow[]> {
  return db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId))
    .orderBy(asc(dishes.id));
}

/** A city holds a few hundred dishes, so search reads them all and applies the rules in code. */
export function catalogueIn(db: DbExecutor, city: City): Promise<CatalogueEntry[]> {
  return db
    .select({ dish: dishes, restaurant: restaurantColumns })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(restaurants.city, city))
    .orderBy(asc(dishes.id));
}
