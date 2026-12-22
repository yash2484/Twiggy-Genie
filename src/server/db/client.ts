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
  // A hosted database can drop a connection at any time, and Node treats an error nobody listens to
  // as fatal. The pool listens only while a connection is idle, and a transaction holds one for
  // longer, so each connection gets its own listener. A lost one can report itself twice.
  pool.on("connect", (client) => {
    client.once("error", (error) => logUnexpected("a database connection", error));
    client.on("error", () => {});
  });
  pool.on("error", () => {});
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
