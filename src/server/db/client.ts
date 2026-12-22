import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";
import { failedQuery, logUnexpected } from "../errors";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** Either the pool or an open transaction. Service functions accept both. */
export type DbExecutor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export function createDb(connectionString: string, max = 5): { db: Db; pool: Pool } {
  const pool = new Pool({
    connectionString,
    max,
    idleTimeoutMillis: 10_000,
    // Without these, one request can wait for ever: for a free connection, or for an answer that a
    // broken network will never bring.
    connectionTimeoutMillis: 10_000,
    query_timeout: 30_000,
  });
  // A hosted database can drop a connection at any time, and Node treats an error nobody listens to
  // as fatal. The pool listens only while a connection is idle, and a transaction holds one for
  // longer, so each connection gets its own listener. A lost one can report itself twice.
  pool.on("connect", (client) => {
    client.once("error", (error) => logUnexpected("a database connection", error));
    client.on("error", () => {});
  });
  pool.on("error", () => {});
  const db = drizzle({ client: pool, schema });
  // Drizzle 0.45 opens a transaction before the block that gives its connection back. If the opening
  // fails, the connection never returns, and once they are all gone the whole app waits for ever.
  db.transaction = async (run, config) => {
    const client = await pool.connect();
    let broken = false;
    try {
      return await drizzle({ client, schema }).transaction(run, config);
    } catch (error) {
      broken = failedQuery(error) !== null;
      throw error;
    } finally {
      // The pool closes a broken one. It does the same after any query of its own that fails.
      client.release(broken);
    }
  };
  return { db, pool };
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
