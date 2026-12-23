import { and, desc, eq, gt, isNull, notInArray } from "drizzle-orm";
import { paiseToRupees } from "@/domain/money";
import type { Db } from "../db/client";
import { memories, orders, restaurants } from "../db/schema";

const MAX_NOTES = 20;
const USUAL_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

export interface Usual {
  dishId: string;
  name: string;
  /** Rupees, from the last time they ordered it. */
  price: number;
  restaurantId: string;
  restaurantName: string;
  times: number;
}

/** What the user really orders, counted from their orders. The model has no say in it. */
export async function usualDishes(db: Db, userId: string, now: Date): Promise<Usual[]> {
  const recent = await db
    .select({ lines: orders.lines, id: restaurants.id, name: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(
      and(
        eq(orders.userId, userId),
        isNull(orders.cancelledAt),
        gt(orders.placedAt, new Date(now.getTime() - USUAL_WINDOW_MS)),
      ),
    )
    .orderBy(desc(orders.placedAt))
    .limit(50);
  const tally = new Map<string, Usual>();
  for (const order of recent) {
    for (const line of order.lines) {
      // A friend's dish says nothing about this user, and may even break their food rules.
      if (line.friend) continue;
      const seen = tally.get(line.dishId);
      if (seen) seen.times += 1;
      else
        tally.set(line.dishId, {
          dishId: line.dishId,
          name: line.name,
          price: paiseToRupees(line.unitPricePaise),
          restaurantId: order.id,
          restaurantName: order.name,
          times: 1,
        });
    }
  }
  // The sort is stable, so among equals the most recent order comes first.
  return [...tally.values()].sort((a, b) => b.times - a.times).slice(0, 5);
}

export function listNotes(db: Db, userId: string) {
  return db
    .select({ id: memories.id, note: memories.note })
    .from(memories)
    .where(eq(memories.userId, userId))
    .orderBy(desc(memories.createdAt))
    .limit(MAX_NOTES);
}

/** Forgets the oldest notes past the limit, so the list a user can see is all that is kept. */
export async function saveNote(db: Db, userId: string, note: string): Promise<void> {
  await db.insert(memories).values({ userId, note }).onConflictDoNothing();
  const newest = db
    .select({ id: memories.id })
    .from(memories)
    .where(eq(memories.userId, userId))
    .orderBy(desc(memories.createdAt))
    .limit(MAX_NOTES);
  await db
    .delete(memories)
    .where(and(eq(memories.userId, userId), notInArray(memories.id, newest)));
}

export async function forgetNote(db: Db, userId: string, noteId: string): Promise<boolean> {
  const gone = await db
    .delete(memories)
    .where(and(eq(memories.id, noteId), eq(memories.userId, userId)))
    .returning({ id: memories.id });
  return gone.length > 0;
}
