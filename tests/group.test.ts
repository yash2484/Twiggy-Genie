import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { friendNameSchema } from "@/contract/group";
import { cartItemSchema } from "@/contract/tools";
import { findInvitation } from "@/server/commerce";
import { carts, groupPicks, groups, orders, profiles, restaurants } from "@/server/db/schema";
import { type Customer, newCustomer, newRestaurant, seedCatalogue } from "./support/commerce";
import { createTestDb, warmPool } from "./support/db";
import { groupFixtures, guest, hosting, lines, newFriend, refusalOf } from "./support/group";

const CONNECTIONS = 20;
const { db, pool } = createTestDb(CONNECTIONS);
beforeAll(() => seedCatalogue(db));
afterAll(() => pool.end());

const { sharedCart, ordersOf, place } = groupFixtures(db);
const DAY = 24 * 60 * 60;
const versionOf = async (host: Customer) =>
  (await db.select().from(carts).where(eq(carts.userId, host.userId)))[0]?.version;

describe("opening a group", () => {
  it("needs a cart, and returns the open group when asked again", async () => {
    const host = await newCustomer(db);
    const group = hosting(host);
    expect((await refusalOf(group.open())).code).toBe("GROUP_NEEDS_CART");
    expect(await group.view()).toBeNull();

    await host.call("add_to_cart", { dish_id: "D0001" });
    const code = await group.open();
    // 22 characters of base64url carry 128 bits.
    expect(code).toMatch(/^[\w-]{22}$/);
    expect(await group.open()).toBe(code);
    expect(await group.view()).toMatchObject({ code, members: [] });
  });

  it("opens one group when asked many times at once", async () => {
    await warmPool(db, CONNECTIONS);
    const host = await newCustomer(db);
    await host.call("add_to_cart", { dish_id: "D0001" });
    const codes = await Promise.all(Array.from({ length: 10 }, () => hosting(host).open()));
    expect(new Set(codes).size).toBe(1);
  });

  it("lets the database refuse a second open group for one host", async () => {
    const { host } = await sharedCart();
    const second = { code: "second", hostId: host.userId, expiresAt: new Date() };
    await expect(db.insert(groups).values(second)).rejects.toMatchObject({
      cause: { constraint: "groups_one_open_per_host" },
    });
  });

  it("gives a new code after closing", async () => {
    const { group, code } = await sharedCart();
    await group.close();
    expect(await group.view()).toBeNull();
    expect(await group.open()).not.toBe(code);
    // Closing twice is fine.
    await group.close();
    await group.close();
  });

  it("lists friends in the order they joined, with how much each picked", async () => {
    const { group, code, rice, dal } = await sharedCart();
    const asha = await newFriend(db, code, "Asha");
    await newFriend(db, code, "Ravi");
    await asha.pick(rice, 2);
    await asha.pick(dal);
    expect((await group.view())?.members).toMatchObject([
      { name: "Asha", dish_count: 3 },
      { name: "Ravi", dish_count: 0 },
    ]);
  });
});

describe("joining a group", () => {
  it("joins once under a trimmed name, and a second join renames", async () => {
    const { group, code } = await sharedCart();
    const friend = guest(await newCustomer(db), code);
    expect((await friend.view()).joined_as).toBeNull();
    expect((await friend.join("  Asha ")).joined_as).toBe("Asha");
    expect((await friend.join("Asha K")).joined_as).toBe("Asha K");
    expect((await group.view())?.members.map((member) => member.name)).toEqual(["Asha K"]);
  });

  it("numbers a name that is taken, and keeps the number on a repeat", async () => {
    const { code } = await sharedCart();
    await newFriend(db, code, "Asha");
    const second = await newFriend(db, code, "Asha");
    expect((await second.view()).joined_as).toBe("Asha 2");
    expect((await second.join("Asha")).joined_as).toBe("Asha 2");
    const third = await newFriend(db, code, "asha");
    expect((await third.view()).joined_as).toBe("asha 3");

    const long = "x".repeat(30);
    await newFriend(db, code, long);
    const cut = await newFriend(db, code, long);
    expect((await cut.view()).joined_as).toBe(`${"x".repeat(28)} 2`);
  });

  it("accepts names from any script and refuses empty, long or hidden ones", () => {
    for (const name of ["Asha", "आशा", "ക്ഷേമ\u200D", "Zoë O'Neil", "x".repeat(30)]) {
      expect(friendNameSchema.safeParse(name).success, name).toBe(true);
    }
    const bad = ["", "   ", "x".repeat(31), "a\nb", "a\u0000", "a\u2028b", "\u202Eahsa", "\u200B"];
    for (const name of bad) {
      expect(friendNameSchema.safeParse(name).success, JSON.stringify(name)).toBe(false);
    }
  });

  it("takes ten friends, even when more join at once, and still lets them rename", async () => {
    await warmPool(db, CONNECTIONS);
    const { group, code } = await sharedCart();
    const people = await Promise.all(
      Array.from({ length: 13 }, async () => guest(await newCustomer(db), code)),
    );
    const outcomes = await Promise.allSettled(people.map((person) => person.join("Asha")));
    const refused = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(refused.map((outcome) => outcome.reason.code)).toEqual(Array(3).fill("GROUP_FULL"));

    const members = (await group.view())?.members ?? [];
    expect(members.map((member) => member.name).sort()).toEqual(
      ["Asha", ...Array.from({ length: 9 }, (_, index) => `Asha ${index + 2}`)].sort(),
    );
    const inside = people[outcomes.findIndex((outcome) => outcome.status === "fulfilled")];
    expect((await inside?.join("Ravi"))?.joined_as).toBe("Ravi");
  });

  it("does not let the host in as a friend", async () => {
    const { host, group, code, rice } = await sharedCart();
    const self = guest(host, code);
    for (const attempt of [() => self.join("Me"), () => self.pick(rice), () => self.view()]) {
      expect((await refusalOf(attempt())).code).toBe("OWN_GROUP");
    }
    expect((await group.view())?.members).toEqual([]);
  });

  it("needs the friend's own food rules first", async () => {
    const { group, code } = await sharedCart();
    const friend = guest(await newCustomer(db), code);
    await db.delete(profiles).where(eq(profiles.userId, friend.userId));
    expect((await refusalOf(friend.join("Asha"))).code).toBe("PROFILE_REQUIRED");
    expect((await refusalOf(friend.view())).code).toBe("PROFILE_REQUIRED");
    expect((await group.view())?.members).toEqual([]);
  });
});

describe("the invitation, before signing in", () => {
  const invitation = (code: string, at = new Date()) => findInvitation({ db, now: () => at }, code);

  it("names the host and the restaurant, and nothing about the host's food or address", async () => {
    const { host, group, code } = await sharedCart();
    const [restaurant] = await db
      .select({ name: restaurants.name, city: restaurants.city })
      .from(restaurants)
      .innerJoin(carts, eq(carts.restaurantId, restaurants.id))
      .where(eq(carts.userId, host.userId));
    const seen = await invitation(code);
    expect(seen).toEqual({ host_name: expect.any(String), restaurant });

    await group.close();
    expect(await invitation(code)).toBeNull();
  });

  it("says nothing for a code that is unknown, malformed, out of date or used up", async () => {
    const { host, code } = await sharedCart();
    expect(await invitation(code, new Date(Date.now() + (DAY + 60) * 1000))).toBeNull();
    expect(await invitation("A".repeat(22))).toBeNull();
    expect(await invitation("\u0000")).toBeNull();
    await place(host);
    expect(await invitation(code)).toBeNull();
  });
});

describe("codes that do not work", () => {
  it("answers unknown, expired, closed and ordered codes identically", async () => {
    const closed = await sharedCart();
    await closed.group.close();
    const ordered = await sharedCart();
    await place(ordered.host);
    const running = await sharedCart();
    const late = await newFriend(db, running.code, "Late");
    late.advance(DAY);

    const stranger = (code: string) => async () => guest(await newCustomer(db), code);
    const visitors = [
      stranger("A".repeat(22)),
      stranger("nope"),
      stranger("\u0000"),
      stranger(closed.code),
      stranger(ordered.code),
      async () => late,
    ];
    const answers: string[] = [];
    for (const visitor of visitors) {
      const person = await visitor();
      const attempts = [() => person.view(), () => person.join("Asha"), () => person.pick("D0001")];
      for (const attempt of attempts) {
        answers.push(JSON.stringify(await refusalOf(attempt())));
      }
    }
    expect(new Set(answers).size).toBe(1);
    expect(JSON.parse(answers[0] as string).code).toBe("GROUP_NOT_FOUND");
  });

  it("runs for 24 hours, then its dishes leave the cart and a new group can open", async () => {
    const { host, group, code, rice, dal } = await sharedCart();
    const asha = await newFriend(db, code, "Asha");
    await asha.pick(dal);
    for (const user of [host, asha]) user.advance(DAY - 30);
    expect((await asha.pick(dal, 2)).total).toBe(400);
    expect((await group.view())?.code).toBe(code);
    const quote = await host.call("preview_order", {});
    expect(quote.total).toBe(500);

    host.advance(60);
    expect(await group.view()).toBeNull();
    expect(lines(await host.call("view_cart", {}))).toEqual([[null, rice, 1]]);
    const { confirmation_id } = quote;
    expect(await host.refused("place_order", { confirmation_id })).toMatchObject({
      code: "CONFIRMATION_STALE",
      details: { changed: ["cart"] },
    });
    expect(await ordersOf(host)).toEqual([]);

    expect(await group.open()).not.toBe(code);
    expect(lines(await host.call("view_cart", {}))).toEqual([[null, rice, 1]]);
  });
});

describe("picking dishes", () => {
  it("puts friends' dishes on the host's cart, marked with their names", async () => {
    const { host, code, rice, dal } = await sharedCart();
    const asha = await newFriend(db, code, "Asha");
    const ravi = await newFriend(db, code, "Ravi");
    await asha.pick(dal, 2);
    // The same dish as the host's stays a line of its own.
    await ravi.pick(rice);

    const cart = await host.call("view_cart", {});
    expect(lines(cart)).toEqual([
      [null, rice, 1],
      ["Asha", dal, 2],
      ["Ravi", rice, 1],
    ]);
    expect(cart.total).toBe(600);
    expect(cart.items.reduce((sum, item) => sum + item.line_total, 0)).toBe(cart.total);
    expect(cart.items[0] && "for" in cart.items[0]).toBe(false);

    const quote = await host.call("preview_order", {});
    expect(quote.items).toEqual(cart.items);
    expect(quote.total).toBe(600);
  });

  it("sets an exact quantity, and 0 removes", async () => {
    const { host, code, dal, rice } = await sharedCart();
    const asha = await newFriend(db, code, "Asha");
    await asha.pick(dal, 3);
    const two = await asha.pick(dal, 2);
    expect(two).toMatchObject({ total: 400, mine: [{ dish_id: dal, quantity: 2 }] });
    expect(await asha.pick(dal, 0)).toMatchObject({ total: 0, mine: [] });
    // Removing what is not there is not an error, so a repeated request is safe.
    expect(await asha.pick(dal, 0)).toMatchObject({ total: 0, mine: [] });
    expect(lines(await host.call("view_cart", {}))).toEqual([[null, rice, 1]]);
    await expect(asha.pick(dal, 51)).rejects.toThrow();
    await expect(asha.pick(dal, -1)).rejects.toThrow();
    expect((await refusalOf(asha.pick("D9999"))).code).toBe("DISH_NOT_FOUND");
  });

  it("needs a name first, and only takes dishes from the host's restaurant", async () => {
    const { host, code, dal } = await sharedCart();
    const stranger = guest(await newCustomer(db), code);
    expect((await refusalOf(stranger.pick(dal))).code).toBe("GROUP_NOT_JOINED");
    const asha = await newFriend(db, code, "Asha");
    expect((await refusalOf(asha.pick("D0001"))).code).toBe("DIFFERENT_RESTAURANT");
    expect((await host.call("view_cart", {})).items).toHaveLength(1);
  });

  it("judges the menu and every pick by the friend's own rules, not the host's", async () => {
    const { host, code, dal, curry } = await sharedCart({ diet: "veg", allergens: ["dairy"] });
    const veg = await newFriend(db, code, "Veg", { diet: "veg" });
    const vegan = await newFriend(db, code, "Milky", { allergens: ["dairy"] });

    const allowed = (view: Awaited<ReturnType<typeof veg.view>>) =>
      view.dishes.filter((dish) => dish.orderable).map((dish) => dish.name);
    expect(allowed(await veg.view())).toEqual(["Lemon Rice", "Dal Makhani"]);
    expect(allowed(await vegan.view())).toEqual(["Lemon Rice", "Mutton Curry"]);
    expect((await vegan.view()).dishes[1]?.blocked_reasons).toMatchObject([
      { code: "ALLERGEN_CONFLICT", message: expect.stringMatching(/dairy/) },
    ]);

    expect((await refusalOf(veg.pick(curry))).code).toBe("DIET_CONFLICT");
    expect((await refusalOf(vegan.pick(dal))).code).toBe("ALLERGEN_CONFLICT");
    // Both of these break the host's rules, and neither is the host's dish.
    await veg.pick(dal);
    await vegan.pick(curry);
    const cart = await host.call("view_cart", {});
    expect(cart.issues).toEqual([]);
    expect(cart.total).toBe(600);
  });

  it("delivers to the host, wherever the friend lives", async () => {
    const { host, code, dal } = await sharedCart();
    const asha = await newFriend(db, code, "Asha", { city: "Pune" });
    const view = await asha.pick(dal);
    const cart = await host.call("view_cart", {});
    expect(view.restaurant).toEqual(cart.restaurant);
    expect(view.dishes[1]?.eta_minutes).toBe(cart.eta_minutes);
  });

  it("uses the slowest dish of anyone for the delivery time", async () => {
    const { host, code, dal } = await sharedCart(undefined, [
      { prepMinutes: 10 },
      { prepMinutes: 35 },
      {},
    ]);
    const before = (await host.call("view_cart", {})).eta_minutes ?? 0;
    await (await newFriend(db, code, "Asha")).pick(dal);
    expect((await host.call("view_cart", {})).eta_minutes).toBe(before + 25);
  });

  it("refuses more once the restaurant closes, and still lets a friend take less", async () => {
    const { host, code, dal, restaurantId } = await sharedCart();
    const asha = await newFriend(db, code, "Asha");
    await asha.pick(dal, 2);
    await db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, restaurantId));
    expect((await refusalOf(asha.pick(dal, 3))).code).toBe("RESTAURANT_CLOSED");
    expect((await asha.pick(dal, 1)).total).toBe(200);
    // One closed restaurant is one problem, however many people picked from it.
    expect((await host.call("view_cart", {})).issues).toMatchObject([
      { code: "RESTAURANT_CLOSED", dish_id: null },
    ]);
  });

  it("loses nothing when friends pick at the same time", async () => {
    await warmPool(db, CONNECTIONS);
    const { host, code, rice, dal, curry } = await sharedCart();
    const friends = await Promise.all(["Asha", "Ravi"].map((name) => newFriend(db, code, name)));
    const before = (await versionOf(host)) ?? 0;
    await Promise.all([
      ...friends.flatMap((friend) => [rice, dal, curry].map((dish) => friend.pick(dish, 2))),
      host.call("add_to_cart", { dish_id: rice }),
    ]);
    const cart = await host.call("view_cart", {});
    expect(cart.items).toHaveLength(7);
    expect(cart.total).toBe(200 + 2 * 1200);
    expect(await versionOf(host)).toBe(before + 7);
  });
});

describe("the host's edits in a group", () => {
  it("never change a friend's dish", async () => {
    const { host, code, rice, dal } = await sharedCart();
    await (await newFriend(db, code, "Asha")).pick(dal, 2);
    const removal = { dish_id: dal, quantity: 0, mode: "set" } as const;
    expect((await host.refused("add_to_cart", removal)).code).toBe("DISH_NOT_IN_CART");
    const swap = { dish_id: rice, replace_dish_id: dal };
    expect((await host.refused("add_to_cart", swap)).code).toBe("DISH_NOT_IN_CART");
    const cart = await host.call("add_to_cart", { dish_id: dal });
    expect(cart.change).toBe("Added 1 x Dal Makhani.");
    expect(lines(cart)).toEqual([
      [null, rice, 1],
      [null, dal, 1],
      ["Asha", dal, 2],
    ]);
  });

  it("can take out the host's last dish and order only for friends", async () => {
    const { host, code, rice, dal, restaurantId } = await sharedCart();
    await (await newFriend(db, code, "Asha")).pick(dal);
    const cart = await host.call("add_to_cart", { dish_id: rice, quantity: 0, mode: "set" });
    expect(cart.change).toBe("Removed Lemon Rice.");
    expect(cart).toMatchObject({ total: 200, restaurant: { restaurant_id: restaurantId } });
    expect((await place(host)).order).toMatchObject({ total: 200, items: [{ for: "Asha" }] });
  });

  it("leaves friends without a menu while the cart is empty", async () => {
    const { host, group, code, rice, dal } = await sharedCart();
    const asha = await newFriend(db, code, "Asha");
    await host.call("add_to_cart", { dish_id: rice, quantity: 0, mode: "set" });
    expect(await asha.view()).toMatchObject({ state: "open", restaurant: null, dishes: [] });
    expect((await refusalOf(asha.pick(dal))).code).toBe("GROUP_NEEDS_CART");
    // The group is still open, so asking again returns it.
    expect(await group.open()).toBe(code);
  });

  it("lets the only friend with dishes change their mind", async () => {
    const { host, code, rice, dal, curry } = await sharedCart();
    const asha = await newFriend(db, code, "Asha");
    await asha.pick(dal);
    await host.call("add_to_cart", { dish_id: rice, quantity: 0, mode: "set" });
    await asha.pick(dal, 0);
    expect(await host.call("view_cart", {})).toMatchObject({
      restaurant: null,
      items: [],
      eta_minutes: null,
      issues: [{ code: "CART_EMPTY" }],
    });
    await asha.pick(curry);
    expect(lines(await host.call("view_cart", {}))).toEqual([["Asha", curry, 1]]);
  });

  it("starting again elsewhere drops the picks and keeps the group", async () => {
    const { host, group, code, dal } = await sharedCart();
    const other = await newRestaurant(db, [{ name: "Idli" }]);
    const asha = await newFriend(db, code, "Asha");
    await asha.pick(dal);
    const move = { dish_id: other.dishIds[0] };
    const refused = await host.refused("add_to_cart", move);
    expect(refused.code).toBe("DIFFERENT_RESTAURANT");
    expect(refused.message).toMatch(/friends/);
    const cart = await host.call("add_to_cart", { ...move, replace_cart: true });
    expect(lines(cart)).toEqual([[null, other.dishIds[0], 1]]);

    expect(await group.view()).toMatchObject({ code, members: [{ name: "Asha", dish_count: 0 }] });
    const view = await asha.view();
    expect(view).toMatchObject({ joined_as: "Asha", mine: [], total: 0 });
    expect(view.dishes.map((dish) => dish.name)).toEqual(["Idli"]);
    await asha.pick(other.dishIds[0]);
    expect((await host.call("view_cart", {})).items).toHaveLength(2);
  });

  it("asks before leaving a restaurant where only friends have dishes", async () => {
    const { host, code, rice, dal } = await sharedCart();
    const other = await newRestaurant(db);
    await (await newFriend(db, code, "Asha")).pick(dal);
    const swap = { dish_id: other.dishIds[0], replace_dish_id: rice };
    expect((await host.refused("add_to_cart", swap)).code).toBe("DIFFERENT_RESTAURANT");
    await host.call("add_to_cart", { dish_id: rice, quantity: 0, mode: "set" });
    const add = { dish_id: other.dishIds[0] };
    expect((await host.refused("add_to_cart", add)).code).toBe("DIFFERENT_RESTAURANT");
    const moved = await host.call("add_to_cart", { ...add, replace_cart: true });
    expect(moved.items).toHaveLength(1);
    expect(moved.change).toMatch(/^Cleared the Fixture/);
  });

  it("closing or removing a friend takes their dishes off the cart", async () => {
    const { host, group, code, rice, dal } = await sharedCart();
    const asha = await newFriend(db, code, "Asha");
    const ravi = await newFriend(db, code, "Ravi");
    await asha.pick(dal);
    await ravi.pick(dal);
    const [first] = (await group.view())?.members ?? [];
    await group.remove(first?.id ?? "");
    expect(lines(await host.call("view_cart", {}))).toEqual([
      [null, rice, 1],
      ["Ravi", dal, 1],
    ]);
    expect((await asha.view()).joined_as).toBeNull();
    expect((await refusalOf(asha.pick(dal))).code).toBe("GROUP_NOT_JOINED");
    expect((await refusalOf(group.remove(first?.id ?? ""))).code).toBe("FRIEND_NOT_FOUND");

    await group.close();
    expect(lines(await host.call("view_cart", {}))).toEqual([[null, rice, 1]]);
  });

  it("cannot remove a friend from somebody else's group", async () => {
    const mine = await sharedCart();
    const theirs = await sharedCart();
    const ravi = await newFriend(db, theirs.code, "Ravi");
    const [member] = (await theirs.group.view())?.members ?? [];
    const error = await refusalOf(mine.group.remove(member?.id ?? ""));
    expect(error.code).toBe("FRIEND_NOT_FOUND");
    expect((await ravi.view()).joined_as).toBe("Ravi");
  });
});

describe("without a group", () => {
  it("returns cart items with exactly the keys they had before", async () => {
    const host = await newCustomer(db);
    const cart = await host.call("add_to_cart", { dish_id: "D0001" });
    const { for: _, ...plain } = cartItemSchema.shape;
    const quote = await host.call("preview_order", {});
    for (const item of [cart.items[0], quote.items[0]]) {
      expect(Object.keys(item ?? {})).toEqual(Object.keys(plain));
    }
    const { order } = await host.call("place_order", { confirmation_id: quote.confirmation_id });
    expect(Object.keys(order?.items[0] ?? {})).not.toContain("for");
    const stored = await db.select().from(orders).where(eq(orders.userId, host.userId));
    expect(Object.keys(stored[0]?.lines[0] ?? {})).not.toContain("friend");
  });

  it("stores picks in their own table", async () => {
    const { code, dal } = await sharedCart();
    const asha = await newFriend(db, code, "Asha");
    await asha.pick(dal, 2);
    const stored = await db.select().from(groupPicks).where(eq(groupPicks.dishId, dal));
    expect(stored).toMatchObject([{ quantity: 2 }]);
  });
});
