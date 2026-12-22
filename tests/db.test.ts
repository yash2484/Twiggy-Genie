import { sql } from "drizzle-orm";
import { afterAll, expect, it, vi } from "vitest";
import { createTestDb } from "./support/db";

const [app, admin] = [createTestDb(1), createTestDb(1)];
afterAll(() => Promise.all([app.pool.end(), admin.pool.end()]));

it("survives losing a connection in the middle of a transaction", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const lost = app.db.transaction(async (tx) => {
      const { rows } = await tx.execute(sql`select pg_backend_pid() as pid`);
      await admin.db.execute(sql`select pg_terminate_backend(${rows[0]?.pid}::int)`);
      await vi.waitFor(() => expect(log).toHaveBeenCalled());
      await tx.execute(sql`select 1`);
    });
    await expect(lost).rejects.toThrow();
    expect(log).toHaveBeenCalledOnce();
    expect((await app.db.execute(sql`select 1 as ok`)).rows).toEqual([{ ok: 1 }]);
  } finally {
    log.mockRestore();
  }
});

it("survives the database closing an idle connection", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const { rows } = await app.db.execute(sql`select pg_backend_pid() as pid`);
    await admin.db.execute(sql`select pg_terminate_backend(${rows[0]?.pid}::int)`);
    await vi.waitFor(() => expect(log).toHaveBeenCalledOnce());
    expect((await app.db.execute(sql`select 1 as ok`)).rows).toEqual([{ ok: 1 }]);
  } finally {
    log.mockRestore();
  }
});
