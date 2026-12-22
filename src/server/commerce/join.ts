import { and, asc, eq } from "drizzle-orm";
import { CommerceError } from "@/contract/errors";
import {
  type Invitation,
  type JoinedGroup,
  type JoinInput,
  MAX_FRIEND_NAME,
  MAX_FRIENDS,
  type PickInput,
} from "@/contract/group";
import type { City } from "@/domain/cities";
import { type Coordinates, travelMinutes } from "@/domain/eta";
import { paiseToRupees } from "@/domain/money";
import type { DbExecutor } from "../db/client";
import {
  carts,
  dishes,
  groupMembers,
  groupPicks,
  groups,
  orders,
  profiles,
  quotes,
  restaurants,
  users,
} from "../db/schema";
import { type Profile, requireProfile } from "../identity/profiles";
import { bumpCart, cartTotalPaise, lockCart, toCartItem } from "./cart";
import {
  type DishRow,
  dishesAt,
  type RestaurantRow,
  requireDish,
  requireRestaurant,
  restaurantColumns,
} from "./catalogue";
import type { CommerceContext } from "./context";
import { checkEligibility, refusal, type Violation } from "./eligibility";
import { isOpenAt } from "./friends";
import { toOrderItem } from "./orders";
import { toDish, toRestaurant } from "./projection";
import { orderProgress } from "./schedule";
import { allergenWarnings } from "./warnings";

/**
 * The friends' side of a group order (ADR 7). Everything returned or thrown here is read by
 * someone who is not the host, so it must not say anything about the host's address, budget or
 * dishes, or about the other friends.
 */

/** All a friend's request may use about the host. */
interface SharedGroup {
  id: string;
  hostId: string;
  hostName: string;
  hostIsGuest: boolean;
  deliverTo: Coordinates & { city: City };
  /** Null until the host has a dish on the cart. */
  restaurantId: string | null;
  isOpen: boolean;
  orderId: string | null;
}

export async function viewJoinedGroup(ctx: CommerceContext, code: string): Promise<JoinedGroup> {
  return ctx.db.transaction(
    async (tx) => {
      const group = await findGroup(tx, code, ctx.now());
      if (!group) throw deadLink();
      if (group.orderId) return orderedView(tx, ctx, group, group.orderId);
      requireGuestOf(group, ctx.userId);
      return openView(tx, ctx, group);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/** For someone who is not signed in yet. Holding the code is what makes them invited. */
export async function findInvitation(
  { db, now }: Pick<CommerceContext, "db" | "now">,
  code: string,
): Promise<Invitation | null> {
  const group = await findGroup(db, code, now());
  if (!group?.isOpen) return null;
  const restaurant = group.restaurantId ? await requireRestaurant(db, group.restaurantId) : null;
  return {
    host_name: hostNameOf(group),
    restaurant: restaurant && { name: restaurant.name, city: restaurant.city },
  };
}

/** Joining again only changes the name. No food changes, so an open quote stays valid. */
export async function joinGroup(
  ctx: CommerceContext,
  code: string,
  { name }: JoinInput,
): Promise<JoinedGroup> {
  const { userId } = ctx;
  return ctx.db.transaction(async (tx) => {
    const group = await lockOpenGroup(tx, ctx, code);
    await requireProfile(tx, userId);
    const members = await tx
      .select({ userId: groupMembers.userId, name: groupMembers.displayName })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, group.id));
    const others = members.filter((member) => member.userId !== userId);
    if (others.length >= MAX_FRIENDS) {
      throw new CommerceError("GROUP_FULL", "This group is full. Ask the host to make room.");
    }
    const displayName = freeName(
      name,
      others.map((member) => member.name),
    );
    await tx
      .insert(groupMembers)
      .values({ groupId: group.id, userId, displayName, joinedAt: ctx.now() })
      .onConflictDoUpdate({
        target: [groupMembers.groupId, groupMembers.userId],
        set: { displayName },
      });
    return openView(tx, ctx, group);
  });
}

/** An edit of the host's cart in every way that matters: same lock, and it voids open quotes. */
export async function pickDish(
  ctx: CommerceContext,
  code: string,
  { dish_id, quantity }: PickInput,
): Promise<JoinedGroup> {
  return ctx.db.transaction(async (tx) => {
    const group = await lockOpenGroup(tx, ctx, code);
    const member = await findMember(tx, group.id, ctx.userId);
    if (!member) {
      throw new CommerceError("GROUP_NOT_JOINED", "Join the group with your name first.");
    }
    const { dish } = await requireDish(tx, dish_id);
    const pick = and(eq(groupPicks.memberId, member.id), eq(groupPicks.dishId, dish.id));
    const [current] = await tx
      .select({ quantity: groupPicks.quantity })
      .from(groupPicks)
      .where(pick);
    // Someone whose rules have changed must still be able to order less of a dish.
    if (quantity > (current?.quantity ?? 0)) await checkPick(tx, ctx, group, dish);

    const now = ctx.now();
    if (quantity === 0) {
      await tx.delete(groupPicks).where(pick);
    } else {
      await tx
        .insert(groupPicks)
        .values({ memberId: member.id, dishId: dish.id, quantity, addedAt: now })
        .onConflictDoUpdate({
          target: [groupPicks.memberId, groupPicks.dishId],
          set: { quantity },
        });
    }
    await bumpCart(tx, group.hostId, now);
    return openView(tx, ctx, group);
  });
}

// --- Finding the group --------------------------------------------------------

const CODE_SHAPE = /^[\w-]{22}$/;

async function findGroup(db: DbExecutor, code: string, now: Date): Promise<SharedGroup | null> {
  if (!CODE_SHAPE.test(code)) return null;
  const [group] = await db
    .select({
      id: groups.id,
      hostId: groups.hostId,
      hostName: users.name,
      hostIsGuest: users.isAnonymous,
      deliverTo: { city: profiles.city, lat: profiles.lat, lng: profiles.lng },
      restaurantId: carts.restaurantId,
      isOpen: isOpenAt(now),
      orderId: groups.orderId,
    })
    .from(groups)
    .innerJoin(users, eq(users.id, groups.hostId))
    .innerJoin(profiles, eq(profiles.userId, groups.hostId))
    .leftJoin(carts, eq(carts.userId, groups.hostId))
    .where(eq(groups.code, code));
  return group ?? null;
}

/** Locks the host's cart, then reads the group again: it may have ended during the wait. */
async function lockOpenGroup(
  tx: DbExecutor,
  ctx: CommerceContext,
  code: string,
): Promise<SharedGroup> {
  const found = await findGroup(tx, code, ctx.now());
  if (!found) throw deadLink();
  await lockCart(tx, found.hostId);
  const group = await findGroup(tx, code, ctx.now());
  if (!group) throw deadLink();
  requireGuestOf(group, ctx.userId);
  return group;
}

function requireGuestOf(group: SharedGroup, userId: string): void {
  if (!group.isOpen) throw deadLink();
  if (group.hostId === userId) {
    throw new CommerceError(
      "OWN_GROUP",
      "This is your own group. Add your dishes to your cart, and send the link to your friends.",
    );
  }
}

function deadLink(): CommerceError {
  return new CommerceError(
    "GROUP_NOT_FOUND",
    "This group link does not work. Ask your friend for a new one.",
  );
}

async function findMember(db: DbExecutor, groupId: string, userId: string) {
  const [member] = await db
    .select({ id: groupMembers.id, name: groupMembers.displayName })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)));
  return member ?? null;
}

/** The second Asha becomes "Asha 2", so the host can tell whose dish is whose. */
function freeName(wanted: string, taken: string[]): string {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  for (let count = 1; ; count++) {
    const suffix = count === 1 ? "" : ` ${count}`;
    const room = MAX_FRIEND_NAME - suffix.length;
    const name = [...wanted].slice(0, room).join("").trimEnd() + suffix;
    if (!used.has(name.toLowerCase())) return name;
  }
}

// --- The friend's own rules ---------------------------------------------------

/** The friend's food rules, and the host's delivery point. */
function violationsFor(
  dish: DishRow,
  { diet, allergens }: Profile,
  { deliverTo }: SharedGroup,
  restaurant: RestaurantRow,
): Violation[] {
  const limits = { city: deliverTo.city, diet, allergens };
  return checkEligibility({ limits, restaurant, dishes: [dish] }).map((violation) =>
    violation.code === "OUT_OF_DELIVERY_AREA"
      ? {
          ...violation,
          // The usual sentence names the city, and this one would be the host's.
          message: `${restaurant.name} does not deliver to this group any more.`,
          details: { restaurant_id: restaurant.id },
        }
      : violation,
  );
}

async function checkPick(
  tx: DbExecutor,
  ctx: CommerceContext,
  group: SharedGroup,
  dish: DishRow,
): Promise<void> {
  if (!group.restaurantId) {
    throw new CommerceError(
      "GROUP_NEEDS_CART",
      "The host has not chosen a restaurant yet. Try again in a moment.",
    );
  }
  const restaurant = await requireRestaurant(tx, group.restaurantId);
  if (dish.restaurantId !== restaurant.id) {
    throw new CommerceError(
      "DIFFERENT_RESTAURANT",
      `This group is ordering from ${restaurant.name}. Pick a dish from its menu.`,
      { dish_id: dish.id, restaurant_id: restaurant.id, restaurant_name: restaurant.name },
    );
  }
  const profile = await requireProfile(tx, ctx.userId);
  const violations = violationsFor(dish, profile, group, restaurant);
  if (violations.length > 0) throw refusal(violations);
}

// --- What the friend sees -----------------------------------------------------

const hostNameOf = ({ hostName, hostIsGuest }: SharedGroup) => (hostIsGuest ? null : hostName);

async function openView(
  db: DbExecutor,
  ctx: CommerceContext,
  group: SharedGroup,
): Promise<JoinedGroup> {
  const profile = await requireProfile(db, ctx.userId);
  const member = await findMember(db, group.id, ctx.userId);
  const restaurant = group.restaurantId ? await requireRestaurant(db, group.restaurantId) : null;
  const menu = restaurant ? await dishesAt(db, restaurant.id) : [];
  // Without a delivery there is no travel time, and a ride of 2,000 minutes would name the host's city.
  const delivers = restaurant?.city === group.deliverTo.city;
  const travel = restaurant && delivers ? travelMinutes(restaurant, group.deliverTo) : null;
  const mine = member
    ? await db
        .select({ dish: dishes, quantity: groupPicks.quantity })
        .from(groupPicks)
        .innerJoin(dishes, eq(dishes.id, groupPicks.dishId))
        .where(eq(groupPicks.memberId, member.id))
        .orderBy(asc(groupPicks.addedAt), asc(groupPicks.dishId))
    : [];
  return {
    state: "open",
    host_name: hostNameOf(group),
    restaurant: restaurant && {
      ...toRestaurant(restaurant, group.deliverTo),
      travel_minutes: travel,
    },
    joined_as: member?.name ?? null,
    dishes: restaurant
      ? menu.map((dish) =>
          toDish(dish, travel ?? 0, violationsFor(dish, profile, group, restaurant)),
        )
      : [],
    mine: mine.map(toCartItem),
    total: paiseToRupees(cartTotalPaise(mine)),
    order: null,
    warnings: allergenWarnings(profile.unverifiableAllergens),
  };
}

/** Only for members. To anyone else the code stopped working when the order was placed. */
async function orderedView(
  db: DbExecutor,
  ctx: CommerceContext,
  group: SharedGroup,
  orderId: string,
): Promise<JoinedGroup> {
  const member = await findMember(db, group.id, ctx.userId);
  const [row] = await db
    .select({ order: orders, restaurant: restaurantColumns, travel: quotes.travelMinutes })
    .from(orders)
    .innerJoin(quotes, eq(quotes.id, orders.quoteId))
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(eq(orders.id, orderId));
  if (!member || !row) throw deadLink();
  const profile = await requireProfile(db, ctx.userId);
  const { cancellable: _, ...progress } = orderProgress(row.order, ctx.now());
  const mine = row.order.lines.flatMap((line) =>
    line.friend?.memberId === member.id
      ? [{ line, item: { ...toOrderItem(line), spice_level: line.friend.spiceLevel } }]
      : [],
  );
  return {
    state: "ordered",
    host_name: hostNameOf(group),
    // The distance as it was ordered. The host's address may have changed since.
    restaurant: { ...toRestaurant(row.restaurant, group.deliverTo), travel_minutes: row.travel },
    joined_as: member.name,
    dishes: [],
    mine: mine.map(({ item }) => item),
    total: paiseToRupees(mine.reduce((sum, { line }) => sum + line.lineTotalPaise, 0)),
    order: progress,
    warnings: allergenWarnings(profile.unverifiableAllergens),
  };
}
