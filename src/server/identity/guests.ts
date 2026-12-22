import { and, eq, inArray, isNotNull, not, or } from "drizzle-orm";
import type { Db } from "../db/client";
import { groupMembers, groups, orders, profiles, quotes } from "../db/schema";

/**
 * When a guest creates an account, keep their food rules and order history. Better Auth deletes
 * the guest afterwards. The unfinished cart is not carried over, and neither is a group that is
 * still collecting dishes for it. A place in a friend's group is.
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
