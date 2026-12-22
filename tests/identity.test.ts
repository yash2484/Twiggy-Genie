import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { LOCALITIES } from "@/domain/localities";
import { accessTokens } from "@/server/db/schema";
import { profileInputSchema, requireProfile, saveProfile } from "@/server/identity/profiles";
import { issueToken, revokeToken, verifyToken } from "@/server/identity/tokens";
import { createTestDb } from "./support/db";
import { newUser } from "./support/users";

const { db, pool } = createTestDb();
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
});
