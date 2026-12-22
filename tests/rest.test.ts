import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
import { toolContract } from "@/contract/tools";
import { seedCatalogue } from "./support/commerce";
import { createTestDb } from "./support/db";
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

/** Signs up through Better Auth and returns the session cookie a browser would hold. */
async function signUp(): Promise<string> {
  const response = await authPost(
    send(
      "POST",
      "/api/auth/sign-up/email",
      { origin: ORIGIN },
      { name: "Web user", email: `${randomUUID()}@example.test`, password: randomUUID() },
    ),
  );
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
