import { existsSync } from "node:fs";
import { createDb } from "@/server/db/client";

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
