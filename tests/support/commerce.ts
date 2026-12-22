import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { CommerceError } from "@/contract/errors";
import { type ToolInput, type ToolName, type ToolOutput, toolContract } from "@/contract/tools";
import { loadDataset } from "@/server/catalog/dataset";
import { importCatalogue } from "@/server/catalog/import";
import { commerce } from "@/server/commerce";
import type { Db } from "@/server/db/client";
import { dishes, restaurants } from "@/server/db/schema";
import { newUser } from "./users";

export async function seedCatalogue(db: Db) {
  await importCatalogue(db, await loadDataset());
}

/** Calls the service the way every adapter does, and checks the result against the contract. */
export function customer(db: Db, userId: string) {
  let offsetMs = 0;
  const now = () => new Date(Date.now() + offsetMs);
  const ctx = { db, userId, now };
  return {
    userId,
    ctx,
    advance(seconds: number) {
      offsetMs += seconds * 1000;
    },
    async call<T extends ToolName>(
      name: T,
      args: ToolInput<T>,
      seen: { cartVersion?: number } = {},
    ): Promise<ToolOutput<T>> {
      const { input, output } = toolContract[name];
      const result = await commerce[name]({ ...ctx, ...seen }, input.parse(args) as never);
      // parse() drops unknown keys, so equality also proves that nothing extra leaked out.
      expect(output.parse(result)).toEqual(result);
      return result;
    },
    /** Runs a call that must be refused and returns the refusal. */
    async refused<T extends ToolName>(name: T, args: ToolInput<T>): Promise<CommerceError> {
      const outcome = await this.call(name, args).catch((error: unknown) => error);
      if (outcome instanceof CommerceError) return outcome;
      throw new Error(`Expected ${name} to be refused, got ${JSON.stringify(outcome) ?? outcome}`);
    },
  };
}

export type Customer = ReturnType<typeof customer>;

export async function newCustomer(db: Db, profile?: Parameters<typeof newUser>[1]) {
  const { userId } = await newUser(db, profile);
  return customer(db, userId);
}

type DishFixture = Partial<Omit<typeof dishes.$inferInsert, "id" | "restaurantId">>;

/** A restaurant only this test knows, so closing it or changing a price affects nobody else. */
export async function newRestaurant(db: Db, menu: DishFixture[] = [{}]) {
  const key = randomUUID().slice(0, 8).toUpperCase();
  const restaurantId = `T${key}`;
  await db.insert(restaurants).values({
    id: restaurantId,
    name: `Fixture ${key}`,
    city: "Bengaluru",
    cuisine: "Fixture",
    untrustedDescription: "",
    lat: 12.98,
    lng: 77.6,
    rating: 1,
    openHours: "10:00-23:00",
    isOpen: true,
    priceBand: 1,
  });
  const dishIds = menu.map((_, index) => `X${key}${index}`);
  await db.insert(dishes).values(
    menu.map((dish, index) => ({
      name: `Test Plate ${index}`,
      vegType: "veg" as const,
      jainFriendly: true,
      spiceLevel: 0,
      allergens: [],
      inferredAllergens: [],
      pricePaise: 10_000,
      prepMinutes: 10,
      rating: 3,
      ...dish,
      id: dishIds[index] as string,
      restaurantId,
    })),
  );
  return { restaurantId, dishIds: dishIds as [string, ...string[]] };
}
