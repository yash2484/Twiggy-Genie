import { getTableColumns, type SQL, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Db } from "../db/client";
import { dishes, restaurants } from "../db/schema";
import type { Dataset } from "./dataset";

const BATCH_SIZE = 500;

export interface ImportResult {
  /** Rows inserted or changed by this run. Zero when the database already matches the files. */
  written: { restaurants: number; dishes: number };
  totals: { restaurants: number; dishes: number };
}

/** `SET col = excluded.col` for every column except the id, applied only when a value differs. */
function overwriteChanged(table: PgTable): { set: Record<string, SQL>; setWhere: SQL } {
  const columns = Object.entries(getTableColumns(table)).filter(([key]) => key !== "id");
  const incoming = (name: string) => sql`excluded.${sql.identifier(name)}`;
  return {
    set: Object.fromEntries(columns.map(([key, column]) => [key, incoming(column.name)])),
    setWhere: sql`(${sql.join(
      columns.map(([, column]) => sql`${column}`),
      sql`, `,
    )}) is distinct from (${sql.join(
      columns.map(([, column]) => incoming(column.name)),
      sql`, `,
    )})`,
  };
}

/** Upserts the catalogue in one transaction. Safe to run any number of times. */
export async function importCatalogue(db: Db, dataset: Dataset): Promise<ImportResult> {
  return db.transaction(async (tx) => {
    let restaurantsWritten = 0;
    for (let i = 0; i < dataset.restaurants.length; i += BATCH_SIZE) {
      const rows = await tx
        .insert(restaurants)
        .values(dataset.restaurants.slice(i, i + BATCH_SIZE))
        .onConflictDoUpdate({ target: restaurants.id, ...overwriteChanged(restaurants) })
        .returning({ id: restaurants.id });
      restaurantsWritten += rows.length;
    }

    let dishesWritten = 0;
    for (let i = 0; i < dataset.dishes.length; i += BATCH_SIZE) {
      const rows = await tx
        .insert(dishes)
        .values(dataset.dishes.slice(i, i + BATCH_SIZE))
        .onConflictDoUpdate({ target: dishes.id, ...overwriteChanged(dishes) })
        .returning({ id: dishes.id });
      dishesWritten += rows.length;
    }

    return {
      written: { restaurants: restaurantsWritten, dishes: dishesWritten },
      totals: { restaurants: await tx.$count(restaurants), dishes: await tx.$count(dishes) },
    };
  });
}
