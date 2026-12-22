import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { CommerceError } from "@/contract/errors";
import { plainText } from "@/contract/text";
import { parseAllergens } from "@/domain/allergens";
import { CITIES, CITY_CENTRES, parseCity } from "@/domain/cities";
import { DIETS, parseDiet } from "@/domain/diet";
import { distanceKm } from "@/domain/eta";
import { paiseToRupees, rupeesToPaise } from "@/domain/money";
import { forgetOverBudgetYes } from "../commerce/budget";
import type { Db, DbExecutor } from "../db/client";
import { profiles } from "../db/schema";
import { HttpError } from "../errors";

export type Profile = typeof profiles.$inferSelect;

/** Accepts the spellings people and test scripts use, and says which values are valid otherwise. */
const dietInput = z.string().transform((value, ctx) => {
  const diet = parseDiet(value);
  if (diet) return diet;
  ctx.addIssue({ code: "custom", message: `Unknown diet. Use one of: ${DIETS.join(", ")}.` });
  return z.NEVER;
});

const cityInput = z.string().transform((value, ctx) => {
  const city = parseCity(value);
  if (city) return city;
  ctx.addIssue({ code: "custom", message: `Unknown city. Use one of: ${CITIES.join(", ")}.` });
  return z.NEVER;
});

const budgetInput = z
  .number()
  .min(1)
  .max(1_000_000)
  .nullish()
  .transform((rupees) => (rupees == null ? null : rupeesToPaise(rupees)));

/** Generous for all six metro areas. Beyond it, travel times stop meaning anything. */
const CITY_RADIUS_KM = 50;

export const profileInputSchema = z
  .object({
    diet: dietInput,
    allergens: z.array(plainText(40)).max(30).nullish(),
    city: cityInput,
    budget: budgetInput,
    address: plainText(200).trim().min(1).nullish(),
    /** Only meaningful with an address. Without it, ETAs start from the city centre. */
    location: z
      .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
      .nullish(),
  })
  .transform((input, ctx) => {
    const centre = CITY_CENTRES[input.city];
    const point = input.location ?? centre;
    if (distanceKm(point, centre) > CITY_RADIUS_KM) {
      ctx.addIssue({
        code: "custom",
        path: ["location"],
        message: `That point is not in ${input.city}. Pick one within ${CITY_RADIUS_KM} km of the city centre.`,
      });
      return z.NEVER;
    }
    const allergens = parseAllergens(input.allergens ?? []);
    return {
      diet: input.diet,
      allergens: allergens.enforced,
      unverifiableAllergens: allergens.unverifiable,
      city: input.city,
      addressLine: input.address ?? null,
      lat: point.lat,
      lng: point.lng,
      budgetPaise: input.budget,
    };
  });

export type ProfileValues = z.output<typeof profileInputSchema>;

export async function findProfile(db: DbExecutor, userId: string): Promise<Profile | null> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  return row ?? null;
}

export async function requireProfile(db: DbExecutor, userId: string): Promise<Profile> {
  const profile = await findProfile(db, userId);
  if (!profile) throw profileRequired();
  return profile;
}

function profileRequired(): CommerceError {
  return new CommerceError(
    "PROFILE_REQUIRED",
    "Set a delivery city and diet before ordering, so unsafe dishes can be filtered out.",
  );
}

/**
 * Every save bumps the version, which invalidates any quote issued under the old profile. A form
 * passes the version it was filled from, so it cannot wipe an allergy that was added since.
 */
export async function saveProfile(
  db: DbExecutor,
  userId: string,
  values: ProfileValues,
  basedOn?: number,
): Promise<Profile> {
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ budgetPaise: profiles.budgetPaise })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .for("update");
    const [row] = await tx
      .insert(profiles)
      .values({ userId, ...values })
      .onConflictDoUpdate({
        target: profiles.userId,
        set: { ...values, version: sql`${profiles.version} + 1`, updatedAt: new Date() },
        setWhere: basedOn === undefined ? undefined : eq(profiles.version, basedOn),
      })
      .returning();
    if (!row) {
      throw new HttpError(
        409,
        "PROFILE_CHANGED",
        "Your profile changed after you opened this page. Reload it, then make your change again.",
      );
    }
    if (before && before.budgetPaise !== row.budgetPaise) await forgetOverBudgetYes(tx, userId);
    return row;
  });
}

/** Only ever adds. The row lock keeps two additions, or an addition and a save, from undoing each other. */
export async function addAllergens(db: Db, userId: string, words: string[]): Promise<Profile> {
  const added = parseAllergens(words);
  const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])].sort();
  return db.transaction(async (tx) => {
    const [profile] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .for("update");
    if (!profile) throw profileRequired();
    const [saved] = await tx
      .update(profiles)
      .set({
        allergens: union(profile.allergens, added.enforced),
        unverifiableAllergens: union(profile.unverifiableAllergens, added.unverifiable),
        version: profile.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(profiles.userId, userId))
      .returning();
    return saved ?? profile;
  });
}

/** What the profile API returns: the names and units that `profileInputSchema` accepts. */
export function toProfileView(profile: Profile) {
  const centre = CITY_CENTRES[profile.city];
  const atCentre = profile.lat === centre.lat && profile.lng === centre.lng;
  return {
    diet: profile.diet,
    allergens: profile.allergens,
    unverifiable_allergens: profile.unverifiableAllergens,
    city: profile.city,
    address: profile.addressLine,
    /** Null means ETAs start from the city centre. */
    location: atCentre ? null : { lat: profile.lat, lng: profile.lng },
    budget: profile.budgetPaise === null ? null : paiseToRupees(profile.budgetPaise),
  };
}

export type ProfileView = ReturnType<typeof toProfileView>;
