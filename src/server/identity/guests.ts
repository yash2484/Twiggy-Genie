import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { orders, profiles, quotes } from "../db/schema";

/**
 * When a guest creates an account, keep their food rules and order history. Better Auth deletes
 * the guest afterwards. The unfinished cart is not carried over.
 */
export async function adoptGuest(
  db: Db,
  { guestId, userId }: { guestId: string; userId: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const existing = await tx.$count(profiles, eq(profiles.userId, userId));
    // Signing in to an account that already has rules must not overwrite them.
    if (existing === 0) {
      await tx.update(profiles).set({ userId }).where(eq(profiles.userId, guestId));
    }
    await tx.update(quotes).set({ userId }).where(eq(quotes.userId, guestId));
    await tx.update(orders).set({ userId }).where(eq(orders.userId, guestId));
  });
}
