import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { POST as addItem } from "@/app/api/cart/items/route";
import { GET as getCart } from "@/app/api/cart/route";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as cancelOrder } from "@/app/api/orders/[id]/cancel/route";
import { GET as getOrder } from "@/app/api/orders/[id]/route";
import { POST as previewOrder } from "@/app/api/orders/preview/route";
import { GET as listOrders, POST as placeOrder } from "@/app/api/orders/route";
import { GET as getProfile, PUT as putProfile } from "@/app/api/profile/route";
import { GET as getMenu } from "@/app/api/restaurants/[id]/menu/route";
import { GET as search } from "@/app/api/restaurants/route";
import { POST as createToken, GET as listTokens } from "@/app/api/tokens/route";
import { toolContract } from "@/contract/tools";
import { getDb } from "@/server/db/client";
import { logUnexpected, withoutQueryValues } from "@/server/errors";
import { sessionUserId } from "@/server/identity/auth";
import { findProfile } from "@/server/identity/profiles";
import { seedCatalogue } from "./support/commerce";
import { createTestDb, warmPool } from "./support/db";
import { bearer, ORIGIN, setTestEnvironment } from "./support/http";
import { newUser } from "./support/users";

setTestEnvironment();
const { db, pool } = createTestDb();
beforeAll(() => seedCatalogue(db));
afterAll(() => pool.end());

type Headers = Record<string, string>;

const get = (path: string, headers: Headers = {}) => new Request(`${ORIGIN}${path}`, { headers });
const send = (method: string, path: string, headers: Headers, body?: unknown) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

const signUpRequest = (name: string) =>
  send(
    "POST",
    "/api/auth/sign-up/email",
    { origin: ORIGIN },
    { name, email: `${randomUUID()}@example.test`, password: randomUUID() },
  );

/** Signs up through Better Auth and returns the session cookie a browser would hold. */
async function signUp(): Promise<string> {
  const response = await authPost(signUpRequest("Web user"));
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

describe("REST with a bearer token", () => {
  it("runs the whole order flow and returns the tool contract's shapes", async () => {
    const auth = bearer((await newUser(db, { diet: "veg" })).token);

    const found = await (await search(get("/api/restaurants?query=dosa&limit=2", auth))).json();
    expect(toolContract.search_restaurants.output.parse(found)).toEqual(found);
    const menu = await (
      await getMenu(get("/api/restaurants/R001/menu", auth), params("R001"))
    ).json();
    expect(menu.dishes).toHaveLength(25);

    const added = await addItem(
      send("POST", "/api/cart/items", auth, { dish_id: "D0001", quantity: 2 }),
    );
    expect(added.headers.get("cache-control")).toBe("no-store");
    expect((await added.json()).total).toBe(686);
    expect((await (await getCart(get("/api/cart", auth))).json()).total).toBe(686);

    const quote = await (await previewOrder(send("POST", "/api/orders/preview", auth))).json();
    const { confirmation_id } = quote;
    const placed = await (
      await placeOrder(send("POST", "/api/orders", auth, { confirmation_id }))
    ).json();
    const id = placed.order.order_id;
    const listed = await (await listOrders(get("/api/orders", auth))).json();
    expect(listed.orders.map((order: { order_id: string }) => order.order_id)).toEqual([id]);
    const tracked = await (await getOrder(get(`/api/orders/${id}`, auth), params(id))).json();
    expect(tracked).toMatchObject({ order_id: id, status: "PLACED" });
    const cancelled = await cancelOrder(send("POST", `/api/orders/${id}/cancel`, auth), params(id));
    expect((await cancelled.json()).status).toBe("CANCELLED");
  });

  it("reads every search filter from the query string", async () => {
    const auth = bearer((await newUser(db)).token);
    const query =
      "?veg_only=true&max_price=300&min_spice=4&max_eta_minutes=30&exclude_allergens=peanut&exclude_allergens=egg,sesame&sort=price&cuisine=";
    const result = await (await search(get(`/api/restaurants${query}`, auth))).json();
    expect(result.applied).toEqual({ diet: "veg", allergens: ["egg", "peanut"] });
    expect(result.warnings.join()).toMatch(/sesame/);
    expect(result.total_dishes).toBe(6);

    for (const bad of ["?max_price=cheap", "?veg_only=maybe", "?sort=random", "?limit=500"]) {
      const response = await search(get(`/api/restaurants${bad}`, auth));
      expect(response.status, bad).toBe(400);
      expect((await response.json()).error.code).toBe("INVALID_INPUT");
    }
  });

  it("sends the website every matching dish on request, and everyone else the best five", async () => {
    const auth = bearer((await newUser(db, { diet: "veg", allergens: ["peanut"] })).token);
    const read = async (query: string) =>
      toolContract.search_restaurants.output.parse(
        await (await search(get(`/api/restaurants?limit=20&max_price=300${query}`, auth))).json(),
      );
    const [five, all] = [await read(""), await read("&dishes=all")];
    expect(five.restaurants.length).toBeGreaterThan(0);
    expect(five.restaurants.some((restaurant) => restaurant.match_count > 5)).toBe(true);

    // Only the length of each list changes. What matches, and in what order, does not.
    const cut = all.restaurants.map((restaurant) => ({
      ...restaurant,
      dishes: restaurant.dishes.slice(0, 5),
    }));
    expect({ ...all, restaurants: cut }).toEqual(five);
    for (const restaurant of all.restaurants) {
      expect(restaurant.dishes).toHaveLength(restaurant.match_count);
      for (const dish of restaurant.dishes) {
        expect(dish).toMatchObject({ veg_type: "veg", orderable: true });
        expect(dish.allergens).not.toContain("peanut");
        expect(dish.price).toBeLessThanOrEqual(300);
      }
    }
  });

  it("refuses text the database cannot store, and bodies no honest client sends", async () => {
    const auth = bearer((await newUser(db)).token);
    for (const dish_id of ["D\u00000001", "D".repeat(1000)]) {
      const response = await addItem(send("POST", "/api/cart/items", auth, { dish_id }));
      expect(response.status).toBe(400);
      expect((await response.text()).length).toBeLessThan(400);
    }
    expect((await search(get("/api/restaurants?query=%00", auth))).status).toBe(400);
    const huge = send("POST", "/api/cart/items", auth, { dish_id: "D0001", pad: "x".repeat(1e6) });
    expect((await addItem(huge)).status).toBe(413);
    const token = send("POST", "/api/eval/token", {}, { diet: "veg", pad: "x".repeat(1e6) });
    expect((await evalToken(token)).status).toBe(413);
  });

  it("treats the names of built-in properties as unknown words", async () => {
    for (const word of ["constructor", "__proto__"]) {
      const token = (profile: object) => evalToken(send("POST", "/api/eval/token", {}, profile));
      expect((await token({ diet: word, city: "Pune" })).status).toBe(400);
      expect((await token({ diet: "veg", city: word })).status).toBe(400);
      const made = await token({ diet: "veg", city: "Pune", allergens: [word] });
      expect(made.status).toBe(200);
      const auth = bearer((await made.json()).token);
      const query = `exclude_allergens=${word}&veg_only=${word}`;
      expect((await search(get(`/api/restaurants?${query}`, auth))).status).toBe(400);
      const excluded = await search(get(`/api/restaurants?exclude_allergens=${word}`, auth));
      expect(excluded.status).toBe(200);
    }
  });

  it("refuses a profile save from a page that is out of date", async () => {
    const auth = bearer((await newUser(db)).token);
    const save = (version?: number) =>
      putProfile(send("PUT", "/api/profile", auth, { diet: "veg", city: "Pune", version }));
    expect((await save(1)).status).toBe(200);
    const late = await save(1);
    expect(late.status).toBe(409);
    expect((await late.json()).error.code).toBe("PROFILE_CHANGED");
    expect((await save()).status).toBe(200);
  });

  it("maps refusals to status codes and keeps the code and details", async () => {
    const auth = bearer((await newUser(db, { allergens: ["tree_nut"] })).token);
    const unsafe = await addItem(send("POST", "/api/cart/items", auth, { dish_id: "D0003" }));
    expect(unsafe.status).toBe(409);
    expect((await unsafe.json()).error).toMatchObject({
      code: "ALLERGEN_CONFLICT",
      details: { allergens: ["tree_nut"] },
    });
    const missing = await getOrder(get("/api/orders/ord_x", auth), params("ord_x"));
    expect(missing.status).toBe(404);
    const notJson = new Request(`${ORIGIN}/api/orders`, {
      method: "POST",
      headers: auth,
      body: "{",
    });
    expect((await placeOrder(notJson)).status).toBe(400);
  });

  it("answers 401 without credentials, and never falls back from a bad token to a cookie", async () => {
    const cookie = await signUp();
    for (const headers of [{}, bearer("twg_nope"), { ...bearer("twg_nope"), cookie }]) {
      const response = await getCart(get("/api/cart", headers));
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe("Bearer");
      expect((await response.json()).error.code).toBe("UNAUTHORIZED");
    }
  });
});

describe("REST with a browser session", () => {
  it("needs a profile first, then lets the owner read and change it", async () => {
    const cookie = await signUp();
    const before = await getProfile(get("/api/profile", { cookie }));
    expect((await before.json()).error.code).toBe("PROFILE_REQUIRED");

    const saved = await putProfile(
      send(
        "PUT",
        "/api/profile",
        { cookie, origin: ORIGIN },
        { diet: "veg", city: "Pune", allergens: ["Peanuts", "sesame"], budget: 400 },
      ),
    );
    const expected = {
      diet: "veg",
      city: "Pune",
      allergens: ["peanut"],
      unverifiable_allergens: ["sesame"],
      budget: 400,
      address: null,
      location: null,
    };
    expect(await saved.json()).toEqual(expected);
    expect(await (await getProfile(get("/api/profile", { cookie }))).json()).toEqual(expected);
    const found = await (await search(get("/api/restaurants", { cookie }))).json();
    expect(found.applied).toEqual({ diet: "veg", allergens: ["peanut"] });
  });

  it("refuses a cookie write without this site's own Origin", async () => {
    const cookie = await signUp();
    const profile = { diet: "veg", city: "Pune" };
    const origins: Headers[] = [{}, { origin: "https://evil.example" }, { origin: "null" }];
    for (const origin of origins) {
      const headers = { cookie, ...origin };
      const response = await putProfile(send("PUT", "/api/profile", headers, profile));
      expect(response.status, JSON.stringify(origin)).toBe(403);
    }
    const untouched = await getProfile(get("/api/profile", { cookie }));
    expect((await untouched.json()).error.code).toBe("PROFILE_REQUIRED");
  });
});

describe("accounts", () => {
  it("refuses a body or a name no honest client sends", async () => {
    expect((await authPost(signUpRequest("x".repeat(1e6)))).status).toBe(413);
    for (const name of ["x".repeat(61), "Asha\u0000"]) {
      expect((await authPost(signUpRequest(name))).status).toBe(400);
    }
    const cookie = await signUp();
    const rename = (name: string) =>
      authPost(send("POST", "/api/auth/update-user", { cookie, origin: ORIGIN }, { name }));
    expect((await rename("x".repeat(61))).status).toBe(400);
    expect((await rename("Asha")).status).toBe(200);
  });

  it("never hold more than ten active tokens, even when asked for many at once", async () => {
    const headers = { cookie: await signUp(), origin: ORIGIN };
    await warmPool(getDb(), 5);
    const made = await Promise.all(
      Array.from({ length: 25 }, () =>
        createToken(send("POST", "/api/tokens", headers, { label: "laptop" })),
      ),
    );
    expect(made.filter(({ status }) => status === 201)).toHaveLength(10);
    expect(made.filter(({ status }) => status === 409)).toHaveLength(15);
    const { tokens } = await (await listTokens(get("/api/tokens", headers))).json();
    expect(tokens).toHaveLength(10);
  });
});

/** Next.js writes whatever a page throws to the log, so what a page throws must hold no secret. */
describe("when the database goes away under a page", () => {
  it("recognises a failed query from another copy of Drizzle, as a build can contain", async () => {
    const query = { query: "select $1", params: ["user_private"] };
    const cause = new Error("Lost it");
    const failed = Object.assign(new Error("params: user_private", { cause }), query);
    const wrapped = new Error("Failed to get session", { cause: failed });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      logUnexpected("a test", wrapped);
      expect(inspect(log.mock.calls)).not.toContain("user_private");
    } finally {
      log.mockRestore();
    }
    await expect(withoutQueryValues(Promise.reject(wrapped))).rejects.toThrow("Lost it");
  });

  it("drops a value that Postgres quotes in the message itself", async () => {
    const refusals = await Promise.all(
      [
        sql`select ${"user_private"}::uuid`,
        sql`select ${"{user_private}"}::int[]`,
        sql`select ${"user_private:"}::tsvector`,
      ].map((query) => withoutQueryValues(db.execute(query)).catch((error: unknown) => error)),
    );
    const seen = inspect(refusals);
    expect(seen).not.toContain("user_private");
    expect(seen).toContain("Database error 22P02");
    expect(seen).toContain("Database error 42601");
  });

  it("drops a key that a provider sends back in its error", () => {
    vi.stubEnv("GENIE_API_KEY", "sk-test-canary-0123");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      logUnexpected("a test", new Error("Wrong key: sk-test-canary-0123"));
      expect(inspect(log.mock.calls)).toContain("Wrong key: [GENIE_API_KEY]");
      expect(inspect(log.mock.calls)).not.toContain("canary");
    } finally {
      log.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("keeps the names of tables, which say what went wrong", async () => {
    const read = db.execute(sql`select * from no_such_table where id = ${"user_private"}`);
    await expect(withoutQueryValues(read)).rejects.toThrow(
      'relation "no_such_table" does not exist',
    );
  });

  it("drops the row that Postgres quotes when a write breaks a constraint", async () => {
    const detail = "Failing row contains (user_private).";
    const failed = Object.assign(new Error("violates not-null constraint"), { detail });
    const thrown = await withoutQueryValues(Promise.reject(failed)).catch((error) => error);
    expect(inspect(thrown)).toContain("violates not-null constraint");
    expect(inspect(thrown)).not.toContain("user_private");
  });

  it("answers account requests with a plain 500, and logs no email or password", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const query = vi.spyOn(Pool.prototype, "query").mockImplementation(() => {
      throw new Error("Lost it");
    });
    try {
      const body = { email: "asha@example.test", password: "password-0123" };
      const response = await authPost(
        send("POST", "/api/auth/sign-in/email", { origin: ORIGIN }, body),
      );
      expect(response.status).toBe(500);
      expect((await response.json()).error.code).toBe("INTERNAL");
      const logged = inspect(log.mock.calls, { depth: 10 });
      expect(logged).toContain("Lost it");
      expect(logged).not.toMatch(/asha@|password-0123|params/);
    } finally {
      query.mockRestore();
      log.mockRestore();
    }
  });

  it("logs why a sign-up could not be saved, without the person's details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await db.execute(
      sql`alter table users add constraint refuse_canary check (name <> 'Canary Name') not valid`,
    );
    try {
      const request = signUpRequest("Canary Name");
      const { email, password } = await request.clone().json();
      expect((await authPost(request)).status).toBe(422);
      const logged = inspect(log.mock.calls, { depth: 10 });
      expect(logged).toContain('violates check constraint "refuse_canary"');
      for (const value of [email, password, "Canary Name"]) expect(logged).not.toContain(value);
    } finally {
      await db.execute(sql`alter table users drop constraint refuse_canary`);
      log.mockRestore();
    }
  });

  it("neither the error nor the log repeats the session token or the user", async () => {
    const cookie = await signUp();
    const token = decodeURIComponent(cookie.split("session_token=")[1] ?? "").split(".")[0] ?? "";
    expect(token.length).toBeGreaterThan(20);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const query = vi.spyOn(Pool.prototype, "query").mockImplementation(() => {
      throw new Error("Lost it");
    });
    try {
      const thrown = [
        await sessionUserId(new Headers({ cookie })).catch((error: unknown) => error),
        await withoutQueryValues(findProfile(getDb(), "user_private")).catch(
          (error: unknown) => error,
        ),
      ];
      const seen = inspect([thrown, log.mock.calls], { depth: 10 });
      expect(seen).toContain("Lost it");
      expect(seen).not.toContain(token);
      expect(seen).not.toContain("user_private");
    } finally {
      query.mockRestore();
      log.mockRestore();
    }
  });
});
