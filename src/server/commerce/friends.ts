import { and, asc, eq, gt, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { Allergen } from "@/domain/allergens";
import type { Diet } from "@/domain/diet";
import type { DbExecutor } from "../db/client";
import { dishes, groupMembers, groupPicks, groups, profiles } from "../db/schema";
import type { DishRow } from "./catalogue";
import { foodViolations, type Violation } from "./eligibility";

/** Who a dish in a group order is for, with the food rules they have right now. */
export interface Friend {
  memberId: string;
  name: string;
  diet: Diet;
  allergens: Allergen[];
}

export interface FriendLine {
  dish: DishRow;
  quantity: number;
  friend: Friend;
}

/** The one definition of an open group. Nothing writes "expired", the clock decides. */
export function isOpenAt(now: Date): SQL<boolean> {
  return sql`(${isNull(groups.closedAt)} and ${gt(groups.expiresAt, now)})`;
}

/** What friends have on this host's cart. A group that has ended or run out adds nothing. */
export function friendLines(db: DbExecutor, hostId: string, now: Date): Promise<FriendLine[]> {
  return db
    .select({
      dish: dishes,
      quantity: groupPicks.quantity,
      friend: {
        memberId: groupMembers.id,
        name: groupMembers.displayName,
        diet: profiles.diet,
        allergens: profiles.allergens,
      },
    })
    .from(groups)
    .innerJoin(groupMembers, eq(groupMembers.groupId, groups.id))
    .innerJoin(groupPicks, eq(groupPicks.memberId, groupMembers.id))
    .innerJoin(profiles, eq(profiles.userId, groupMembers.userId))
    .innerJoin(dishes, eq(dishes.id, groupPicks.dishId))
    .where(and(eq(groups.hostId, hostId), isOpenAt(now)))
    .orderBy(
      asc(groupMembers.joinedAt),
      asc(groupMembers.id),
      asc(groupPicks.addedAt),
      asc(groupPicks.dishId),
    );
}

/**
 * The host learns that a friend's dish does not fit and never why, because the reason is the
 * friend's diet or allergy. The friend sees the reason on their own menu.
 */
export function friendViolations(lines: readonly FriendLine[]): Violation[] {
  return lines
    .filter(({ dish, friend }) => foodViolations(friend, dish).length > 0)
    .map(({ dish, friend }) => ({
      code: "FRIEND_RULES_CONFLICT",
      message: `${friend.name}'s ${dish.name} no longer fits their food rules.`,
      dish_id: dish.id,
      details: { dish_id: dish.id, dish_name: dish.name, friend: friend.name },
    }));
}

/**
 * Takes friends' dishes off a host's cart: everyone's, or one friend's. Returns whether there were
 * any. Needs the cart's row lock, and the caller bumps the cart version.
 */
export async function dropPicks(
  tx: DbExecutor,
  hostId: string,
  memberId?: string,
): Promise<boolean> {
  const members = tx
    .select({ id: groupMembers.id })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(
      and(
        eq(groups.hostId, hostId),
        isNull(groups.closedAt),
        memberId ? eq(groupMembers.id, memberId) : undefined,
      ),
    );
  const dropped = await tx
    .delete(groupPicks)
    .where(inArray(groupPicks.memberId, members))
    .returning({ dishId: groupPicks.dishId });
  return dropped.length > 0;
}

/** Ends the open group with the order it led to, so friends can follow their food. */
export async function endGroup(
  tx: DbExecutor,
  hostId: string,
  { orderId, now }: { orderId: string; now: Date },
): Promise<void> {
  await tx
    .update(groups)
    .set({ closedAt: now, orderId })
    .where(and(eq(groups.hostId, hostId), isOpenAt(now)));
}
