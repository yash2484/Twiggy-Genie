import { and, eq, exists, inArray, isNotNull, not, or } from "drizzle-orm";
import type { Db } from "../db/client";
import { groupMembers, groups, memories, orders, profiles, quotes } from "../db/schema";

/**
 * When a guest creates an account, keep their food rules, taste notes and order history. Better Auth
 * deletes the guest afterwards, and with them their unfinished cart, a group that is still collecting
 * dishes for it, and any preview they did not use. A preview must stay behind: it names the
 * guest's dishes, which the account's rules may forbid. A place in a friend's group is kept.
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
    await tx
      .update(groups)
      .set({ hostId: userId })
      .where(and(eq(groups.hostId, guestId), isNotNull(groups.orderId)));
    // Nobody is in a group twice, or in their own. Those places go when the guest is deleted.
    const alreadyIn = tx
      .select({ id: groups.id })
      .from(groups)
      .leftJoin(groupMembers, eq(groupMembers.groupId, groups.id))
      .where(or(eq(groups.hostId, userId), eq(groupMembers.userId, userId)));
    await tx
      .update(groupMembers)
      .set({ userId })
      .where(and(eq(groupMembers.userId, guestId), not(inArray(groupMembers.groupId, alreadyIn))));
  });
}
