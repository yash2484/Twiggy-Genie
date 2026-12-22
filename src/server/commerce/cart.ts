import { asc, eq, sql } from "drizzle-orm";
import type { Cart, ToolOutput } from "@/contract/tools";
import { etaMinutes, travelMinutes } from "@/domain/eta";
import { paiseToRupees } from "@/domain/money";
import type { DbExecutor } from "../db/client";
import { cartItems, carts, dishes } from "../db/schema";
import { type Profile, requireProfile } from "../identity/profiles";
import { budgetViolation, overBy, type SpendingLimit, spendingLimit } from "./budget";
import { type DishRow, type RestaurantRow, requireRestaurant } from "./catalogue";
import type { CommerceContext } from "./context";
import { checkEligibility, toIssue, type Violation } from "./eligibility";
import { type Friend, type FriendLine, friendLines, friendViolations } from "./friends";
import { toRestaurant } from "./projection";
import { allergenWarnings } from "./warnings";

export interface CartLine {
  dish: DishRow;
  quantity: number;
  /** Missing on the host's own dishes. */
  friend?: Friend;
}

export interface CartState {
  version: number;
  /** Null exactly when there are no lines, neither the user's own nor a friend's. */
  restaurant: RestaurantRow | null;
  /** The user's own dishes. The only ones `add_to_cart` changes and the budget covers. */
  lines: CartLine[];
  /** What friends picked in the user's open group (ADR 7). */
  friendLines: FriendLine[];
  capPaise: number | null;
  overBudgetAccepted: boolean;
}

const NO_CART: CartState = {
  version: 0,
  restaurant: null,
  lines: [],
  friendLines: [],
  capPaise: null,
  overBudgetAccepted: false,
};

/** Everything that would be cooked, delivered and paid for. */
export function allLines(cart: Pick<CartState, "lines" | "friendLines">): CartLine[] {
  return [...cart.lines, ...cart.friendLines];
}

/**
 * With a lock, call this inside a transaction. The row is locked first and the lines are read
 * after, so they belong to the version that comes back with them.
 */
export async function loadCart(
  db: DbExecutor,
  { userId, now }: Pick<CommerceContext, "userId" | "now">,
  lock?: "update" | "share",
): Promise<CartState> {
  const query = db.select().from(carts).where(eq(carts.userId, userId));
  const [row] = lock ? await query.for(lock) : await query;
  if (!row) return NO_CART;
  const lines = await db
    .select({ dish: dishes, quantity: cartItems.quantity })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .where(eq(cartItems.userId, userId))
    .orderBy(asc(cartItems.addedAt), asc(cartItems.dishId));
  const picked = await friendLines(db, userId, now());
  // Friends can take off the last dish, and the row keeps the restaurant so they can pick another.
  const empty = lines.length + picked.length === 0;
  return {
    version: row.version,
    restaurant: row.restaurantId && !empty ? await requireRestaurant(db, row.restaurantId) : null,
    lines,
    friendLines: picked,
    capPaise: row.spendCapPaise,
    overBudgetAccepted: row.overBudgetAccepted,
  };
}

/** Every change to friends' dishes takes this lock first, the same one the host's edits take. */
export async function lockCart(tx: DbExecutor, userId: string): Promise<void> {
  await tx
    .select({ version: carts.version })
    .from(carts)
    .where(eq(carts.userId, userId))
    .for("update");
}

/** Voids every open quote for this cart. Call it with the lock held. */
export async function bumpCart(tx: DbExecutor, userId: string, now: Date): Promise<void> {
  await tx
    .update(carts)
    .set({ version: sql`${carts.version} + 1`, updatedAt: now })
    .where(eq(carts.userId, userId));
}

/** Changes with every edit, so it tells whether a cart is still the one a question was about. */
export async function cartVersion(db: DbExecutor, userId: string): Promise<number | null> {
  const [cart] = await db
    .select({ version: carts.version })
    .from(carts)
    .where(eq(carts.userId, userId));
  return cart?.version ?? null;
}

export function lineTotalPaise({ dish, quantity }: CartLine): number {
  return dish.pricePaise * quantity;
}

export function cartTotalPaise(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + lineTotalPaise(line), 0);
}

export interface CartAssessment {
  totalPaise: number;
  /** The part the user's budget covers. Equal to the total unless friends picked something. */
  ownPaise: number;
  prepMinutes: number;
  travelMinutes: number;
  limit: SpendingLimit;
  violations: Violation[];
}

/** Everything that decides whether this cart can be ordered now. Preview refuses exactly these. */
export function assessCart(cart: CartState, profile: Profile): CartAssessment {
  const lines = allLines(cart);
  const totalPaise = cartTotalPaise(lines);
  const ownPaise = cartTotalPaise(cart.lines);
  const limit = spendingLimit(profile.budgetPaise, cart.capPaise);
  const { restaurant } = cart;
  if (!restaurant) {
    const empty: Violation = {
      code: "CART_EMPTY",
      message: "The cart is empty. Add a dish first.",
      dish_id: null,
      details: {},
    };
    return { totalPaise, ownPaise, prepMinutes: 0, travelMinutes: 0, limit, violations: [empty] };
  }
  const shared = cart.friendLines.length > 0;
  const overBudget = cart.overBudgetAccepted ? null : budgetViolation(ownPaise, limit, shared);
  return {
    totalPaise,
    ownPaise,
    prepMinutes: etaMinutes(
      lines.map(({ dish }) => dish.prepMinutes),
      0,
    ),
    travelMinutes: travelMinutes(restaurant, profile),
    limit,
    violations: [
      ...checkEligibility({
        limits: profile,
        restaurant,
        dishes: cart.lines.map(({ dish }) => dish),
      }),
      ...friendViolations(cart.friendLines),
      ...(overBudget ? [overBudget] : []),
    ],
  };
}

export function toCartItem(line: CartLine): Cart["items"][number] {
  const { dish, quantity, friend } = line;
  return {
    dish_id: dish.id,
    name: dish.name,
    quantity,
    unit_price: paiseToRupees(dish.pricePaise),
    line_total: paiseToRupees(lineTotalPaise(line)),
    veg_type: dish.vegType,
    spice_level: dish.spiceLevel,
    // A cart line has one allergen list, so it carries everything we enforce.
    allergens: [...dish.allergens, ...dish.inferredAllergens],
    ...(friend && { for: friend.name }),
  };
}

export function toCart(cart: CartState, profile: Profile): Cart {
  const { totalPaise, ownPaise, limit, violations, ...time } = assessCart(cart, profile);
  return {
    restaurant: cart.restaurant && toRestaurant(cart.restaurant, profile),
    items: allLines(cart).map(toCartItem),
    total: paiseToRupees(totalPaise),
    eta_minutes: cart.restaurant && etaMinutes([time.prepMinutes], time.travelMinutes),
    budget: {
      limit: limit.limitPaise === null ? null : paiseToRupees(limit.limitPaise),
      source: limit.source,
      over_by: paiseToRupees(overBy(ownPaise, limit)),
      over_budget_accepted: cart.overBudgetAccepted,
    },
    issues: violations.map(toIssue),
    warnings: allergenWarnings(profile.unverifiableAllergens),
  };
}

export async function viewCart(ctx: CommerceContext): Promise<ToolOutput<"view_cart">> {
  return ctx.db.transaction(
    async (tx) => {
      const profile = await requireProfile(tx, ctx.userId);
      return toCart(await loadCart(tx, ctx), profile);
    },
    // One snapshot, so the items always match the total's cart row.
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
