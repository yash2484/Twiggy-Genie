import { and, eq, exists } from "drizzle-orm";
import type { Db } from "../db/client";
import { memories, orders, profiles, quotes } from "../db/schema";

/**
 * When a guest creates an account, keep their food rules, taste notes and order history. Better Auth deletes
 * the guest afterwards, and with them their unfinished cart and any preview they did not use. A
 * preview must stay behind: it names the guest's dishes, which the account's rules may forbid.
 */
export async function adoptGuest(
  db: Db,
  { guestId, userId }: { guestId: string; userId: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const existing = await tx.$count(profiles, eq(profiles.userId, userId));
    // Signing in to an account that already has rules must not change what it knows.
    if (existing === 0) {
      await tx.update(profiles).set({ userId }).where(eq(profiles.userId, guestId));
      await tx.update(memories).set({ userId }).where(eq(memories.userId, guestId));
    }
    const placed = tx.select().from(orders).where(eq(orders.quoteId, quotes.id));
    await tx
      .update(quotes)
      .set({ userId })
      .where(and(eq(quotes.userId, guestId), exists(placed)));
    await tx.update(orders).set({ userId }).where(eq(orders.userId, guestId));
  });
}
