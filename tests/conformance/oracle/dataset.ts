import { readFileSync } from "node:fs";
import { z } from "zod";

/**
 * The oracle's own reading of the supplied files. It deliberately shares nothing with the importer
 * or with src/domain: a mistake there must show up as a disagreement, not be repeated here.
 */

export const CITY_NAMES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITY_NAMES)[number];

/** The seven labels in the files, plus `fish`, which only a dish name reveals. */
export const LABELS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
  "fish",
] as const;
export type Label = (typeof LABELS)[number];

const restaurantRow = z.strictObject({
  id: z.string(),
  name: z.string(),
  city: z.enum(CITY_NAMES),
  cuisine: z.string(),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.int(),
});

const dishRow = z.strictObject({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.int(),
  allergens: z.array(z.enum(LABELS)),
  price: z.number(),
  prep_minutes: z.int(),
  rating: z.number(),
});

const intentRow = z.strictObject({
  id: z.int(),
  profile: z.strictObject({
    diet: z.enum(["veg", "eggetarian", "jain", "nonveg"]),
    allergens: z.array(z.enum(LABELS)),
    city: z.enum(CITY_NAMES),
    budget: z.number().optional(),
  }),
  text: z.string(),
  expect: z.record(z.string(), z.union([z.boolean(), z.number(), z.string()])),
});

export type RestaurantRow = z.infer<typeof restaurantRow>;
export type DishRow = z.infer<typeof dishRow>;
export type IntentRow = z.infer<typeof intentRow>;

function load(file: string): unknown {
  const url = new URL(`../../../data/twiggy_genie_v1/${file}`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8"));
}

export const restaurants: RestaurantRow[] = z.array(restaurantRow).parse(load("restaurants.json"));
export const dishes: DishRow[] = z.array(dishRow).parse(load("dishes.json"));
export const intents: IntentRow[] = z.array(intentRow).parse(load("intents.json"));
