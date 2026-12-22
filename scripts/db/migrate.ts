import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "@/server/db/client";
import { env } from "@/server/env";

const { db, pool } = createDb(env().DATABASE_URL, 1);
try {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrations are up to date.");
} finally {
  await pool.end();
}
