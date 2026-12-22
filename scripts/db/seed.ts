import { loadDataset } from "@/server/catalog/dataset";
import { importCatalogue } from "@/server/catalog/import";
import { createDb } from "@/server/db/client";
import { env } from "@/server/env";

const EXPECTED = { restaurants: 120, dishes: 3000 };

const { db, pool } = createDb(env().DATABASE_URL, 1);
try {
  const started = performance.now();
  const { written, totals } = await importCatalogue(db, await loadDataset());
  const ms = Math.round(performance.now() - started);
  console.log(`Wrote ${written.restaurants} restaurants and ${written.dishes} dishes in ${ms} ms.`);
  console.log(`Catalogue holds ${totals.restaurants} restaurants and ${totals.dishes} dishes.`);
  if (totals.restaurants !== EXPECTED.restaurants || totals.dishes !== EXPECTED.dishes) {
    throw new Error(`Expected ${EXPECTED.restaurants} restaurants and ${EXPECTED.dishes} dishes.`);
  }
} finally {
  await pool.end();
}
