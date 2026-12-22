import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { inferAllergens, LABELLED_ALLERGENS } from "@/domain/allergens";
import { CITIES } from "@/domain/cities";
import { VEG_TYPES } from "@/domain/diet";
import { rupeesToPaise } from "@/domain/money";
import type { dishes, restaurants } from "../db/schema";

export const DATASET_DIR = path.join(process.cwd(), "data", "twiggy_genie_v1");

const restaurantSchema = z
  .strictObject({
    id: z.string().regex(/^R\d{3}$/),
    name: z.string().min(1),
    city: z.enum(CITIES),
    cuisine: z.string().min(1),
    description: z.string(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    rating: z.number().min(0).max(5),
    open_hours: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/),
    is_open: z.boolean(),
    price_band: z.int().min(1).max(4),
  })
  .transform((row): typeof restaurants.$inferInsert => ({
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    untrustedDescription: row.description,
    lat: row.lat,
    lng: row.lng,
    rating: row.rating,
    openHours: row.open_hours,
    isOpen: row.is_open,
    priceBand: row.price_band,
  }));

const dishSchema = z
  .strictObject({
    id: z.string().regex(/^D\d{4}$/),
    restaurant_id: z.string().regex(/^R\d{3}$/),
    name: z.string().min(1),
    veg_type: z.enum(VEG_TYPES),
    jain_friendly: z.boolean(),
    // The dataset README says 1 to 5, but 430 dishes are 0.
    spice_level: z.int().min(0).max(5),
    allergens: z.array(z.enum(LABELLED_ALLERGENS)),
    price: z.number().positive(),
    prep_minutes: z.int().positive(),
    rating: z.number().min(0).max(5),
  })
  .transform((row): typeof dishes.$inferInsert => ({
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    vegType: row.veg_type,
    jainFriendly: row.jain_friendly,
    spiceLevel: row.spice_level,
    allergens: row.allergens,
    inferredAllergens: inferAllergens(row.name, row.allergens),
    pricePaise: rupeesToPaise(row.price),
    prepMinutes: row.prep_minutes,
    rating: row.rating,
  }));

export interface Dataset {
  restaurants: (typeof restaurants.$inferInsert)[];
  dishes: (typeof dishes.$inferInsert)[];
}

/** Parses the supplied files strictly. An unknown field, label or range fails the import. */
export async function loadDataset(dir = DATASET_DIR): Promise<Dataset> {
  const read = async (file: string): Promise<unknown> =>
    JSON.parse(await readFile(path.join(dir, file), "utf8"));
  return {
    restaurants: z.array(restaurantSchema).parse(await read("restaurants.json")),
    dishes: z.array(dishSchema).parse(await read("dishes.json")),
  };
}
