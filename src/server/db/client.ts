import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** Either the pool or an open transaction. Service functions accept both. */
export type DbExecutor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export function createDb(connectionString: string, max = 5): { db: Db; pool: Pool } {
  const pool = new Pool({ connectionString, max, idleTimeoutMillis: 10_000 });
  return { db: drizzle({ client: pool, schema }), pool };
}

// Next.js reloads modules in development. Keeping the pool on globalThis avoids leaking one per reload.
const globalForDb = globalThis as { twiggyDb?: Db };

export function getDb(): Db {
  globalForDb.twiggyDb ??= createDb(env().DATABASE_URL).db;
  return globalForDb.twiggyDb;
}
