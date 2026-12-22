import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { createDb, type Db } from "@/server/db/client";

const DEFAULT_URL = "postgres://twiggy:twiggy@localhost:5433/twiggy_test";

/** Refuses any database not named like a test database, because the suites truncate tables. */
export function testDatabaseUrl(): string {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_URL;
  if (!new URL(url).pathname.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must point at a database whose name ends in _test.");
  }
  return url;
}

export function createTestDb(max = 5) {
  return createDb(testDatabaseUrl(), max);
}

/**
 * Opens every pooled connection up front. Otherwise the first of N parallel calls finishes while
 * the rest are still connecting, and a concurrency test passes without any concurrency.
 */
export async function warmPool(db: Db, size: number) {
  await Promise.all(Array.from({ length: size }, () => db.execute(sql`select pg_sleep(0.2)`)));
}
