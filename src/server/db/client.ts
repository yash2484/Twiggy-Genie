import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";
import { logUnexpected } from "../errors";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** Either the pool or an open transaction. Service functions accept both. */
export type DbExecutor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export function createDb(connectionString: string, max = 5): { db: Db; pool: Pool } {
  const pool = new Pool({ connectionString, max, idleTimeoutMillis: 10_000 });
  // A hosted database closes idle connections when it goes to sleep. The pool opens a new one for
  // the next query, but without a listener Node treats the lost one as fatal.
  pool.on("error", (error) => logUnexpected("an idle database connection", error));
  return { db: drizzle({ client: pool, schema }), pool };
}

// Next.js reloads modules in development. Keeping the pool on globalThis avoids leaking one per reload.
const globalForDb = globalThis as { twiggyDb?: Db };

export function getDb(): Db {
  if (!globalForDb.twiggyDb) {
    const { db, pool } = createDb(env().DATABASE_URL);
    // Lets Vercel close idle connections before it suspends the instance. Elsewhere it does nothing.
    attachDatabasePool(pool);
    globalForDb.twiggyDb = db;
  }
  return globalForDb.twiggyDb;
}
