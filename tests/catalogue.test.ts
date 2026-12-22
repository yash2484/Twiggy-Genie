import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DATASET_DIR, loadDataset } from "@/server/catalog/dataset";
import { importCatalogue } from "@/server/catalog/import";
import { dishes, restaurants } from "@/server/db/schema";
import { createTestDb } from "./support/db";

const { db, pool } = createTestDb();

beforeAll(async () => {
  await db.execute(sql`truncate ${restaurants}, ${dishes} cascade`);
});
afterAll(() => pool.end());

describe("catalogue import", () => {
  it("loads all 120 restaurants and 3,000 dishes, and a second run changes nothing", async () => {
    const dataset = await loadDataset();
    const first = await importCatalogue(db, dataset);
    expect(first).toEqual({
      written: { restaurants: 120, dishes: 3000 },
      totals: { restaurants: 120, dishes: 3000 },
    });

    const second = await importCatalogue(db, dataset);
    expect(second.written).toEqual({ restaurants: 0, dishes: 0 });
    expect(second.totals).toEqual(first.totals);
  });

  it("repairs a drifted row and touches only that row", async () => {
    await db.update(dishes).set({ pricePaise: 1 }).where(eq(dishes.id, "D0001"));
    const result = await importCatalogue(db, await loadDataset());
    expect(result.written).toEqual({ restaurants: 0, dishes: 1 });
  });

  it("stores every dish exactly as the supplied file states it", async () => {
    const source = JSON.parse(await readFile(path.join(DATASET_DIR, "dishes.json"), "utf8"));
    const stored = await db.select().from(dishes).orderBy(dishes.id);
    expect(
      stored.map((dish) => ({
        id: dish.id,
        restaurant_id: dish.restaurantId,
        name: dish.name,
        veg_type: dish.vegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        allergens: dish.allergens,
        price: dish.pricePaise / 100,
        prep_minutes: dish.prepMinutes,
        rating: dish.rating,
      })),
    ).toEqual(source);
  });

  it("marks every fish dish, and nothing else, with the inferred fish allergen", async () => {
    const rows = await db.select().from(dishes);
    const inferred = rows.filter((dish) => dish.inferredAllergens.includes("fish"));
    expect(inferred.length).toBe(93);
    expect(inferred.every((dish) => dish.name.startsWith("Fish Fry"))).toBe(true);
  });
});
