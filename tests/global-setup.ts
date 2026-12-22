import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "@/server/db/client";
import { testDatabaseUrl } from "./support/db";

export default async function setup() {
  const { db, pool } = createDb(testDatabaseUrl(), 1);
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
  } finally {
    await pool.end();
  }
}
