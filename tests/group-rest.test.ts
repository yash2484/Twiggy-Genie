import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { POST as addItem } from "@/app/api/cart/items/route";
import { GET as getCart } from "@/app/api/cart/route";
import { DELETE as removeMember } from "@/app/api/group/members/[id]/route";
import { DELETE as closeGroup, GET as getGroup, POST as openGroup } from "@/app/api/group/route";
import { PUT as putPick } from "@/app/api/join/[code]/picks/route";
import { GET as getJoined, POST as postJoin } from "@/app/api/join/[code]/route";
import { POST as previewOrder } from "@/app/api/orders/preview/route";
import { POST as placeOrder } from "@/app/api/orders/route";
import { PUT as putProfile } from "@/app/api/profile/route";
import { groupCodeSchema, hostGroupSchema, joinedGroupSchema } from "@/contract/group";
import { seedCatalogue } from "./support/commerce";
import { createTestDb } from "./support/db";
import { bearer, ORIGIN, setTestEnvironment } from "./support/http";
import { newUser } from "./support/users";

setTestEnvironment();
const { db, pool } = createTestDb();
beforeAll(() => seedCatalogue(db));
afterAll(() => pool.end());

type Headers = Record<string, string>;

/** Calls one endpoint as one person and returns the status and the body. */
function api(headers: Headers) {
  const request = (method: string, path: string, body?: unknown) =>
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const read = async (pending: Response | Promise<Response>) => {
    const response = await pending;
    const text = await response.text();
    if (response.ok && text) expect(response.headers.get("cache-control")).toBe("no-store");
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };
  const at = (code: string) => ({ params: Promise.resolve({ code }) });
  return {
    add: (dishId: string, quantity = 1) =>
      read(addItem(request("POST", "/api/cart/items", { dish_id: dishId, quantity }))),
    cart: () => read(getCart(request("GET", "/api/cart"))),
    preview: () => read(previewOrder(request("POST", "/api/orders/preview"))),
    place: (id: string) =>
      read(placeOrder(request("POST", "/api/orders", { confirmation_id: id }))),
    open: () => read(openGroup(request("POST", "/api/group"))),
    group: () => read(getGroup(request("GET", "/api/group"))),
    close: () => read(closeGroup(request("DELETE", "/api/group"))),
    remove: (id: string) =>
      read(
        removeMember(request("DELETE", `/api/group/members/${id}`), {
          params: Promise.resolve({ id }),
        }),
      ),
    join: (code: string, body: unknown) =>
      read(postJoin(request("POST", `/api/join/${code}`, body), at(code))),
    joined: (code: string) => read(getJoined(request("GET", `/api/join/${code}`), at(code))),
    pick: (code: string, body: unknown) =>
      read(putPick(request("PUT", `/api/join/${code}/picks`, body), at(code))),
  };
}

const person = async (profile?: Parameters<typeof newUser>[1]) =>
  api(bearer((await newUser(db, profile)).token));

/** Starts as a guest the way the website does, and returns the session cookie. */
async function guestSession(): Promise<Headers> {
  const response = await authPost(
    new Request(`${ORIGIN}/api/auth/sign-in/anonymous`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: "{}",
    }),
  );
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const headers = { cookie, origin: ORIGIN };
  const saved = await putProfile(
    new Request(`${ORIGIN}/api/profile`, {
      method: "PUT",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ diet: "veg", city: "Bengaluru" }),
    }),
  );
  expect(saved.status).toBe(200);
  return headers;
}

describe("group orders over REST", () => {
  it("runs from a shared link to one order for everybody", async () => {
    const [host, asha] = [await person(), await person()];
    const tooEarly = await host.open();
    expect([tooEarly.status, tooEarly.body.error.code]).toEqual([409, "GROUP_NEEDS_CART"]);
    expect((await host.group()).body).toEqual({ group: null });

    await host.add("D0001");
    const opened = await host.open();
    expect(opened.status).toBe(200);
    expect(groupCodeSchema.strict().parse(opened.body)).toEqual(opened.body);
    const { code } = opened.body;

    const before = await asha.joined(code);
    expect(joinedGroupSchema.parse(before.body)).toEqual(before.body);
    expect(before.body).toMatchObject({ state: "open", joined_as: null, mine: [], order: null });
    expect(before.body.dishes).toHaveLength(25);

    expect((await asha.join(code, { name: " Asha " })).body.joined_as).toBe("Asha");
    const picked = await asha.pick(code, { dish_id: "d0002", quantity: 2 });
    expect(picked.body).toEqual((await asha.joined(code)).body);
    expect(picked.body.mine).toMatchObject([{ dish_id: "D0002", quantity: 2 }]);

    const { group } = (await host.group()).body;
    expect(hostGroupSchema.parse({ group })).toEqual({ group });
    expect(group).toMatchObject({ code, members: [{ name: "Asha", dish_count: 2 }] });
    const cart = (await host.cart()).body;
    expect(cart.items[1]).toMatchObject({ dish_id: "D0002", for: "Asha" });
    expect(cart.total).toBe(343 + picked.body.total);

    const quote = (await host.preview()).body;
    const placed = (await host.place(quote.confirmation_id)).body;
    expect(placed).toMatchObject({ status: "placed", order: { total: cart.total } });
    const after = await asha.joined(code);
    expect(joinedGroupSchema.parse(after.body)).toEqual(after.body);
    expect(after.body).toMatchObject({ state: "ordered", order: { status: "PLACED" } });
    expect((await host.group()).body).toEqual({ group: null });
  });

  it("removes a friend and closes the group with an empty answer", async () => {
    const [host, asha] = [await person(), await person()];
    await host.add("D0001");
    const { code } = (await host.open()).body;
    await asha.join(code, { name: "Asha" });
    await asha.pick(code, { dish_id: "D0002", quantity: 1 });
    const { id } = (await host.group()).body.group.members[0];

    expect(await host.remove(id)).toEqual({ status: 204, body: null });
    expect((await host.cart()).body.items).toHaveLength(1);
    const again = await host.remove(id);
    expect([again.status, again.body.error.code]).toEqual([404, "FRIEND_NOT_FOUND"]);
    expect((await host.remove("not-an-id")).status).toBe(400);

    expect(await host.close()).toEqual({ status: 204, body: null });
    expect((await asha.joined(code)).status).toBe(404);
    expect(await host.close()).toEqual({ status: 204, body: null });
  });

  it("maps refusals to status codes", async () => {
    const [host, asha] = [await person(), await person({ allergens: ["tree_nut"] })];
    await host.add("D0001");
    const { code } = (await host.open()).body;
    const answer = async (
      pending: Promise<{ status: number; body: { error: { code: string } } }>,
    ) => {
      const { status, body } = await pending;
      return [status, body.error.code];
    };
    const pick = { dish_id: "D0003", quantity: 1 };
    expect(await answer(asha.pick(code, pick))).toEqual([409, "GROUP_NOT_JOINED"]);
    for (const body of [
      {},
      { name: "" },
      { name: "a\u0007" },
      { name: 7 },
      { name: "x".repeat(31) },
    ]) {
      expect(await answer(asha.join(code, body))).toEqual([400, "INVALID_INPUT"]);
    }
    await asha.join(code, { name: "Asha" });
    expect(await answer(asha.pick(code, pick))).toEqual([409, "ALLERGEN_CONFLICT"]);
    for (const quantity of [-1, 51, 1.5, "2", undefined]) {
      expect(await answer(asha.pick(code, { ...pick, quantity }))).toEqual([400, "INVALID_INPUT"]);
    }
    expect(await answer(asha.pick(code, { dish_id: "D9999", quantity: 1 }))).toEqual([
      404,
      "DISH_NOT_FOUND",
    ]);
    expect(await answer(host.joined(code))).toEqual([409, "OWN_GROUP"]);
    for (const dead of ["nope", "\u0000", "A".repeat(22), "../cart"]) {
      expect(await answer(asha.joined(dead))).toEqual([404, "GROUP_NOT_FOUND"]);
    }
  });

  it("needs somebody to be signed in", async () => {
    const nobody = api({});
    const calls = [
      () => nobody.open(),
      () => nobody.group(),
      () => nobody.close(),
      () => nobody.remove("x"),
      () => nobody.joined("x"),
      () => nobody.join("x", { name: "Asha" }),
      () => nobody.pick("x", { dish_id: "D0001", quantity: 1 }),
    ];
    for (const call of calls) expect((await call()).status).toBe(401);
  });

  it("works between two guests, and refuses writes started by another site", async () => {
    const [hostSession, friendSession] = [await guestSession(), await guestSession()];
    const [host, friend] = [api(hostSession), api(friendSession)];
    await host.add("D0001");
    const { code } = (await host.open()).body;
    expect((await friend.joined(code)).body.host_name).toBe("A friend");
    const forged = api({ ...friendSession, origin: "https://evil.example" });
    expect((await forged.join(code, { name: "Mallory" })).status).toBe(403);
    expect((await friend.join(code, { name: "Asha" })).body.joined_as).toBe("Asha");
  });
});
