import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOCALITIES } from "@/domain/localities";
import { listNotes, saveNote } from "@/server/agent/memory";
import { accessTokens, users } from "@/server/db/schema";
import { adoptGuest } from "@/server/identity/guests";
import {
  addAllergens,
  profileInputSchema,
  requireProfile,
  saveProfile,
} from "@/server/identity/profiles";
import { issueToken, revokeToken, verifyToken } from "@/server/identity/tokens";
import { newCustomer, seedCatalogue } from "./support/commerce";
import { createTestDb } from "./support/db";
import { newUser } from "./support/users";

const { db, pool } = createTestDb(10);
beforeAll(() => seedCatalogue(db));
afterAll(() => pool.end());

describe("eval users", () => {
  it("creates a separate user and token every time, even for the same profile", async () => {
    const [a, b] = [await newUser(db), await newUser(db)];
    expect(a.userId).not.toBe(b.userId);
    expect(a.token).not.toBe(b.token);
    expect((await verifyToken(db, a.token))?.userId).toBe(a.userId);
  });

  it("normalises the profile and keeps allergies the catalogue cannot check", async () => {
    const { userId } = await newUser(db, {
      diet: "Non-Veg",
      city: "bangalore",
      allergens: ["Peanuts", "sesame"],
      budget: 500,
    });
    expect(await requireProfile(db, userId)).toMatchObject({
      diet: "nonveg",
      city: "Bengaluru",
      allergens: ["peanut"],
      unverifiableAllergens: ["sesame"],
      budgetPaise: 50_000,
      version: 1,
    });
  });

  it("rejects an unknown diet or city instead of guessing", () => {
    expect(profileInputSchema.safeParse({ diet: "keto", city: "Pune" }).success).toBe(false);
    expect(profileInputSchema.safeParse({ diet: "veg", city: "Atlantis" }).success).toBe(false);
    expect(profileInputSchema.safeParse({ diet: "veg", city: "Pune", budget: -5 }).success).toBe(
      false,
    );
  });

  it("rejects a delivery point that is not in the city the profile names", () => {
    const at = (location: { lat: number; lng: number }) =>
      profileInputSchema.safeParse({ diet: "veg", city: "Pune", address: "1", location });
    expect(at({ lat: 28.6139, lng: 77.209 }).success).toBe(false);
    expect(at({ lat: 0, lng: 0 }).success).toBe(false);
    expect(at({ lat: 18.5362, lng: 73.8939 }).success).toBe(true);
  });

  it("accepts every neighbourhood the profile form offers", () => {
    for (const [city, places] of Object.entries(LOCALITIES)) {
      for (const location of Object.values(places)) {
        expect(profileInputSchema.safeParse({ diet: "veg", city, location }).success).toBe(true);
      }
    }
  });
});

describe("tokens", () => {
  it("never stores the raw token", async () => {
    const { userId, token } = await newUser(db);
    const [row] = await db.select().from(accessTokens).where(eq(accessTokens.userId, userId));
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("rejects unknown, malformed, expired and revoked tokens", async () => {
    const { userId, token } = await newUser(db);
    expect(await verifyToken(db, "twg_nope")).toBeNull();
    expect(await verifyToken(db, "")).toBeNull();

    const old = await issueToken(db, { userId, purpose: "genie", now: new Date(0) });
    expect(await verifyToken(db, old.token)).toBeNull();

    const tokenId = (await verifyToken(db, token))?.tokenId ?? "";
    const stranger = await newUser(db);
    expect(await revokeToken(db, { userId: stranger.userId, tokenId })).toBe(false);
    expect(await verifyToken(db, token)).not.toBeNull();
    expect(await revokeToken(db, { userId, tokenId })).toBe(true);
    expect(await verifyToken(db, token)).toBeNull();
  });
});

describe("profiles", () => {
  it("bumps the version on every save so older quotes stop matching", async () => {
    const { userId } = await newUser(db);
    const updated = await saveProfile(
      db,
      userId,
      profileInputSchema.parse({ diet: "veg", city: "Pune", allergens: ["egg"] }),
    );
    expect(updated).toMatchObject({ version: 2, diet: "veg", city: "Pune", allergens: ["egg"] });
  });

  it("refuses commerce for a user without a profile", async () => {
    await expect(requireProfile(db, "missing")).rejects.toMatchObject({ code: "PROFILE_REQUIRED" });
  });

  it("keeps every allergy when several are added at the same moment", async () => {
    const { userId } = await newUser(db, { allergens: ["egg"] });
    const added = ["peanut", "soy", "dairy", "sesame", "gluten"];
    await Promise.all(added.map((allergen) => addAllergens(db, userId, [allergen])));
    const profile = await requireProfile(db, userId);
    expect(profile.allergens).toEqual(["dairy", "egg", "gluten", "peanut", "soy"]);
    expect(profile.unverifiableAllergens).toEqual(["sesame"]);
    expect(profile.version).toBe(6);
  });

  it("does not undo a profile save when an allergy is added at the same moment", async () => {
    for (let round = 0; round < 10; round += 1) {
      const { userId } = await newUser(db);
      const values = profileInputSchema.parse({ diet: "veg", city: "Pune" });
      await Promise.all([saveProfile(db, userId, values), addAllergens(db, userId, ["peanut"])]);
      expect(await requireProfile(db, userId)).toMatchObject({ diet: "veg", city: "Pune" });
    }
  });

  it("refuses a save made from a page that is out of date", async () => {
    const { userId } = await newUser(db);
    await addAllergens(db, userId, ["peanut"]);
    const values = profileInputSchema.parse({ diet: "veg", city: "Pune" });
    await expect(saveProfile(db, userId, values, 1)).rejects.toMatchObject({ status: 409 });
    expect((await requireProfile(db, userId)).allergens).toEqual(["peanut"]);
    expect(await saveProfile(db, userId, values, 2)).toMatchObject({ version: 3, diet: "veg" });
  });

  it.each([{ budget: 0.001 }, { address: "12 MG\u0000Road" }, { allergens: ["pea\u0000nut"] }])(
    "rejects %j before it reaches the database",
    (broken) => {
      const parsed = profileInputSchema.safeParse({ diet: "veg", city: "Pune", ...broken });
      expect(parsed.success).toBe(false);
    },
  );
});

describe("a guest who signs in", () => {
  it("cannot use a guest's preview on the account's own cart", async () => {
    // Both carts and both profiles are at the same version, so only the owner tells them apart.
    const guest = await newCustomer(db);
    const account = await newCustomer(db, { diet: "veg", allergens: ["peanut"] });
    await guest.call("add_to_cart", { dish_id: "D0002" });
    await account.call("add_to_cart", { dish_id: "D0001" });
    const quote = await guest.call("preview_order", {});

    await adoptGuest(db, { guestId: guest.userId, userId: account.userId });
    const refusal = await account.refused("place_order", {
      confirmation_id: quote.confirmation_id,
    });
    expect(refusal.code).toBe("CONFIRMATION_NOT_FOUND");
  });

  it("keeps their taste notes in a new account, and leaves those of an old one alone", async () => {
    const guest = await newCustomer(db);
    const account = randomUUID();
    await db.insert(users).values({ id: account, name: "New", email: `${account}@example.test` });
    await saveNote(db, guest.userId, "likes it hot");
    await adoptGuest(db, { guestId: guest.userId, userId: account });
    expect(await listNotes(db, account)).toMatchObject([{ note: "likes it hot" }]);

    const second = await newCustomer(db);
    await saveNote(db, second.userId, "hates it hot");
    await adoptGuest(db, { guestId: second.userId, userId: account });
    expect(await listNotes(db, account)).toMatchObject([{ note: "likes it hot" }]);
  });

  it("keeps their orders", async () => {
    const guest = await newCustomer(db);
    const account = await newCustomer(db);
    await guest.call("add_to_cart", { dish_id: "D0001" });
    const { confirmation_id } = await guest.call("preview_order", {});
    const { order } = await guest.call("place_order", { confirmation_id });

    await adoptGuest(db, { guestId: guest.userId, userId: account.userId });
    expect((await account.call("track_order", {})).order_id).toBe(order?.order_id);
    // The used id still answers with the order it placed, so a lost reply can be recovered.
    const again = await account.refused("place_order", { confirmation_id });
    expect(again).toMatchObject({
      code: "CONFIRMATION_USED",
      details: { order_id: order?.order_id },
    });
  });
});
