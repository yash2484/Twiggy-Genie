import { type AddressInfo, connect, createServer } from "node:net";
import { sql } from "drizzle-orm";
import { afterAll, expect, it, vi } from "vitest";
import { createDb } from "@/server/db/client";
import { createTestDb, testDatabaseUrl } from "./support/db";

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

/** A database behind a network that can cut a connection, or go silent, when it sees some SQL. */
async function throughBadNetwork(max: number) {
  const fault = { on: "", how: "cut" as "cut" | "silence" };
  const target = new URL(testDatabaseUrl());
  const proxy = createServer((near) => {
    const far = connect(Number(target.port), target.hostname);
    const close = () => {
      near.destroy();
      far.destroy();
    };
    for (const socket of [near, far]) socket.on("error", close).on("close", close);
    far.pipe(near);
    near.on("data", (sent) => {
      const hit = fault.on !== "" && sent.includes(fault.on);
      if (hit && fault.how === "cut") close();
      else if (!hit) far.write(sent);
    });
  });
  await new Promise<void>((ready) => proxy.listen(0, "127.0.0.1", ready));
  const url = new URL(target);
  url.host = `127.0.0.1:${(proxy.address() as AddressInfo).port}`;
  url.searchParams.set("query_timeout", "400");
  const { db, pool } = createDb(url.href, max);
  const close = async () => {
    await pool.end();
    proxy.close();
  };
  return { db, pool, fault, close };
}

it.each([
  { on: "begin", how: "cut" },
  { on: "begin", how: "silence" },
  { on: "select 2", how: "cut" },
  { on: "select 2", how: "silence" },
  { on: "commit", how: "cut" },
  { on: "commit", how: "silence" },
] as const)("gets every connection back after $how at $on", async (what) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { db, pool, fault, close } = await throughBadNetwork(2);
  const transaction = () => db.transaction((tx) => tx.execute(sql`select 2 as ok`));
  try {
    Object.assign(fault, what);
    // More than the pool holds, so a single one that never came back would show.
    for (let n = 0; n < 5; n += 1) await expect(transaction()).rejects.toThrow();
    fault.on = "";
    const results = await Promise.all([1, 2, 3, 4].map(transaction));
    expect(results.map(({ rows }) => rows)).toEqual(Array(4).fill([{ ok: 2 }]));
    expect(pool.waitingCount).toBe(0);
  } finally {
    await close();
    log.mockRestore();
  }
});

it("keeps the connection when the app itself calls a transaction off", async () => {
  const { db, pool } = createTestDb(1);
  const pid = async () => (await db.execute(sql`select pg_backend_pid() as pid`)).rows[0]?.pid;
  const before = await pid();
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(sql`create table called_off (id int)`);
      throw new Error("Changed my mind");
    }),
  ).rejects.toThrow("Changed my mind");
  expect(await pid()).toBe(before);
  const { rows } = await db.execute(sql`select to_regclass('called_off') as made`);
  expect(rows).toEqual([{ made: null }]);
  await pool.end();
});
