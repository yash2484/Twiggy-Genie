import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { CommerceError } from "@/contract/errors";
import type { GroupCode, HostGroup } from "@/contract/group";
import { groupMembers, groupPicks, groups } from "../db/schema";
import { allLines, bumpCart, loadCart, lockCart } from "./cart";
import type { CommerceContext } from "./context";
import { dropPicks, isOpenAt } from "./friends";

/** The host's side of a group order (ADR 7). The friends' side is in `join.ts`. */

const GROUP_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** 128 random bits, so a code cannot be guessed and holding one is the invitation. */
const newCode = () => randomBytes(16).toString("base64url");

export async function openGroup(ctx: CommerceContext): Promise<GroupCode> {
  const { userId } = ctx;
  return ctx.db.transaction(async (tx) => {
    const cart = await loadCart(tx, ctx, "update");
    const now = ctx.now();
    const [open] = await tx
      .select({ code: groups.code })
      .from(groups)
      .where(and(eq(groups.hostId, userId), isOpenAt(now)));
    if (open) return open;
    if (allLines(cart).length === 0) {
      throw new CommerceError(
        "GROUP_NEEDS_CART",
        "Add a dish first. Friends pick from the restaurant your cart is at.",
      );
    }
    // A group that ran out still takes up the host's one open place.
    await tx
      .update(groups)
      .set({ closedAt: now })
      .where(and(eq(groups.hostId, userId), isNull(groups.closedAt)));
    const code = newCode();
    const expiresAt = new Date(now.getTime() + GROUP_LIFETIME_MS);
    await tx.insert(groups).values({ code, hostId: userId, expiresAt, createdAt: now });
    return { code };
  });
}

export async function viewGroup(ctx: CommerceContext): Promise<HostGroup> {
  const rows = await ctx.db
    .select({
      code: groups.code,
      expiresAt: groups.expiresAt,
      memberId: groupMembers.id,
      name: groupMembers.displayName,
      dishCount: sql<number>`coalesce(sum(${groupPicks.quantity}), 0)::int`,
    })
    .from(groups)
    .leftJoin(groupMembers, eq(groupMembers.groupId, groups.id))
    .leftJoin(groupPicks, eq(groupPicks.memberId, groupMembers.id))
    .where(and(eq(groups.hostId, ctx.userId), isOpenAt(ctx.now())))
    .groupBy(groups.id, groupMembers.id)
    .orderBy(asc(groupMembers.joinedAt), asc(groupMembers.id));
  const [group] = rows;
  if (!group) return { group: null };
  return {
    group: {
      code: group.code,
      expires_at: group.expiresAt.toISOString(),
      members: rows.flatMap(({ memberId, name, dishCount }) =>
        memberId && name ? [{ id: memberId, name, dish_count: dishCount }] : [],
      ),
    },
  };
}

export async function closeGroup(ctx: CommerceContext): Promise<void> {
  const { userId } = ctx;
  await ctx.db.transaction(async (tx) => {
    await lockCart(tx, userId);
    const now = ctx.now();
    if (await dropPicks(tx, userId)) await bumpCart(tx, userId, now);
    await tx
      .update(groups)
      .set({ closedAt: now })
      .where(and(eq(groups.hostId, userId), isNull(groups.closedAt)));
  });
}

/** Someone with the link can come back. Closing the group is what makes the link useless. */
export async function removeFriend(ctx: CommerceContext, memberId: string): Promise<void> {
  const { userId } = ctx;
  await ctx.db.transaction(async (tx) => {
    await lockCart(tx, userId);
    const now = ctx.now();
    const hadPicks = await dropPicks(tx, userId, memberId);
    const ownGroup = tx
      .select({ id: groups.id })
      .from(groups)
      .where(and(eq(groups.hostId, userId), isOpenAt(now)));
    const removed = await tx
      .delete(groupMembers)
      .where(and(eq(groupMembers.id, memberId), inArray(groupMembers.groupId, ownGroup)))
      .returning({ id: groupMembers.id });
    if (removed.length === 0) {
      throw new CommerceError("FRIEND_NOT_FOUND", "That friend is not in your group.");
    }
    if (hadPicks) await bumpCart(tx, userId, now);
  });
}
