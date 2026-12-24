import { and, eq, notInArray, sql } from "drizzle-orm";
import { CommerceError } from "@/contract/errors";
import { MAX_QUANTITY_PER_DISH, type ToolArgs, type ToolOutput } from "@/contract/tools";
import type { DbExecutor } from "../db/client";
import { cartItems, carts } from "../db/schema";
import { type Profile, requireProfile } from "../identity/profiles";
import { budgetViolation, dishPriceViolation, parseCap, spendingLimit } from "./budget";
import { allLines, type CartLine, type CartState, cartTotalPaise, loadCart, toCart } from "./cart";
import { type CatalogueEntry, requireDish } from "./catalogue";
import type { CommerceContext } from "./context";
import { checkEligibility, refusal } from "./eligibility";
import { dropPicks } from "./friends";

type EditArgs = ToolArgs<"add_to_cart">;

/**
 * One transaction under the cart's row lock, so concurrent edits queue up and none is lost. A
 * refusal throws, which rolls everything back.
 */
export async function addToCart(
  ctx: CommerceContext,
  args: EditArgs,
): Promise<ToolOutput<"add_to_cart">> {
  return ctx.db.transaction(async (tx) => {
    const profile = await requireProfile(tx, ctx.userId);
    const target = await requireDish(tx, args.dish_id);
    // Version 0 is what a user without a cart is told, so the two mean the same.
    await tx.insert(carts).values({ userId: ctx.userId, version: 0 }).onConflictDoNothing();
    const before = await loadCart(tx, ctx, "update");
    const isTheCartTheySaw = (ctx.cartVersion ?? before.version) === before.version;
    const allowed = isTheCartTheySaw
      ? args
      : { ...args, replace_cart: false, allow_over_budget: false };
    const after = applyEdit(before, target, allowed, profile);
    await saveCart(tx, ctx, after);
    return { ...toCart(after, profile), change: describeChange(before, after, target, args) };
  });
}

function quantityOf(cart: CartState, dishId: string): number {
  return cart.lines.find(({ dish }) => dish.id === dishId)?.quantity ?? 0;
}

/** Returns the cart after the edit, or throws the reason it is refused. */
function applyEdit(
  cart: CartState,
  { dish, restaurant }: CatalogueEntry,
  args: EditArgs,
  profile: Profile,
): CartState {
  const current = quantityOf(cart, dish.id);
  const replacedId = args.replace_dish_id;
  checkRequest(cart, args, current);

  // Swapping a dish for itself restarts its count, the same as removing and adding it.
  const base = replacedId === dish.id ? 0 : current;
  const quantity = args.mode === "add" ? base + args.quantity : args.quantity;
  const grows = quantity > current;
  if (grows) {
    const violations = checkEligibility({ limits: profile, restaurant, dishes: [dish] });
    if (violations.length > 0) throw refusal(violations);
  }

  const kept = cart.lines.filter((line) => line.dish.id !== replacedId || replacedId === dish.id);
  const shared = cart.friendLines.length > 0;
  const switching = (kept.length > 0 || shared) && cart.restaurant?.id !== restaurant.id;
  if (switching && !args.replace_cart) throw differentRestaurant(cart, restaurant);
  if (quantity > MAX_QUANTITY_PER_DISH) {
    throw new CommerceError(
      "QUANTITY_LIMIT",
      `One order can hold at most ${MAX_QUANTITY_PER_DISH} of a dish.`,
      { dish_id: dish.id, limit: MAX_QUANTITY_PER_DISH, in_cart: current, requested: quantity },
    );
  }

  const lines = withQuantity(switching ? [] : kept, { dish, quantity });
  const friendLines = switching ? [] : cart.friendLines;
  const version = cart.version + 1;
  if (lines.length === 0) {
    return {
      version,
      restaurant: shared ? cart.restaurant : null,
      lines,
      friendLines,
      capPaise: null,
      overBudgetAccepted: false,
    };
  }

  const inherited = switching ? null : cart.capPaise;
  const capPaise = args.max_total === undefined ? inherited : parseCap(args.max_total, "max_total");
  const dishCapPaise = args.max_price === undefined ? null : parseCap(args.max_price, "max_price");
  // An earlier yes covered the limit of that time. It does not cover a limit stated since.
  const accepted = !switching && args.max_total === undefined && cart.overBudgetAccepted;
  const overBudget = budgetViolation(
    cartTotalPaise(lines),
    spendingLimit(profile.budgetPaise, capPaise),
    friendLines.length > 0,
  );
  // Someone over their limit must be able to work their way back down.
  const onlyReduces = !grows && (quantity < current || replacedId !== undefined);
  const overTotal = accepted || onlyReduces ? null : overBudget;
  const overDish = current === 0 ? dishPriceViolation(dish, dishCapPaise) : null;
  // The total is asked about first: a yes to it is the larger permission and covers the dish too.
  const blocked = overTotal ?? overDish;
  if (blocked && !args.allow_over_budget) throw refusal([blocked]);
  return {
    version,
    restaurant,
    lines,
    friendLines,
    capPaise,
    overBudgetAccepted: accepted || (overBudget !== null && args.allow_over_budget),
  };
}

function checkRequest(cart: CartState, args: EditArgs, current: number): void {
  const replacedId = args.replace_dish_id;
  if (args.quantity === 0 && replacedId) {
    throw new CommerceError("INVALID_INPUT", "A swap needs a quantity of at least 1.");
  }
  if (args.quantity === 0 && args.mode === "add") {
    throw new CommerceError(
      "INVALID_INPUT",
      "Adding 0 changes nothing. To remove a dish, use mode 'set' with quantity 0.",
    );
  }
  const missing = [
    args.quantity === 0 && current === 0 ? args.dish_id : null,
    replacedId && quantityOf(cart, replacedId) === 0 ? replacedId : null,
  ].find((id) => id !== null);
  if (missing) {
    const friends = cart.friendLines.some(({ dish }) => dish.id === missing);
    throw new CommerceError(
      "DISH_NOT_IN_CART",
      friends
        ? `Dish ${missing} was picked by a friend, so only they can change it. The host can remove them from the group.`
        : `Dish ${missing} is not in the cart.`,
      { dish_id: missing, in_cart: cart.lines.map(({ dish }) => dish.id) },
    );
  }
}

function differentRestaurant(cart: CartState, requested: CatalogueEntry["restaurant"]) {
  const friendsToo = cart.friendLines.length > 0 ? ", friends' dishes included," : "";
  return new CommerceError(
    "DIFFERENT_RESTAURANT",
    `The cart has dishes from ${cart.restaurant?.name}, and one order covers one restaurant. Adding this means emptying the cart${friendsToo} and starting again at ${requested.name}.`,
    {
      cart_restaurant_id: cart.restaurant?.id ?? null,
      cart_restaurant_name: cart.restaurant?.name ?? null,
      requested_restaurant_id: requested.id,
      requested_restaurant_name: requested.name,
    },
  );
}

/** Keeps a dish in its place when only the quantity changes. */
function withQuantity(lines: CartLine[], line: CartLine): CartLine[] {
  const exists = lines.some(({ dish }) => dish.id === line.dish.id);
  const next = exists
    ? lines.map((old) => (old.dish.id === line.dish.id ? line : old))
    : [...lines, line];
  return next.filter(({ quantity }) => quantity > 0);
}

async function saveCart(tx: DbExecutor, ctx: CommerceContext, cart: CartState): Promise<void> {
  const { userId } = ctx;
  await tx
    .update(carts)
    .set({
      version: cart.version,
      restaurantId: cart.restaurant?.id ?? null,
      spendCapPaise: cart.capPaise,
      overBudgetAccepted: cart.overBudgetAccepted,
      updatedAt: ctx.now(),
    })
    .where(eq(carts.userId, userId));
  if (cart.friendLines.length === 0) await dropPicks(tx, userId);

  const kept = cart.lines.map(({ dish }) => dish.id);
  await tx
    .delete(cartItems)
    .where(and(eq(cartItems.userId, userId), notInArray(cartItems.dishId, kept)));
  if (cart.lines.length === 0) return;
  await tx
    .insert(cartItems)
    .values(cart.lines.map(({ dish, quantity }) => ({ userId, dishId: dish.id, quantity })))
    .onConflictDoUpdate({
      target: [cartItems.userId, cartItems.dishId],
      set: { quantity: sql`excluded.quantity` },
    });
}

/** Used once an order is placed. Bumping the version voids every other quote for the old cart. */
export async function clearCart(
  tx: DbExecutor,
  ctx: CommerceContext,
  version: number,
): Promise<void> {
  await saveCart(tx, ctx, {
    version: version + 1,
    restaurant: null,
    lines: [],
    friendLines: [],
    capPaise: null,
    overBudgetAccepted: false,
  });
}

function describeChange(
  before: CartState,
  after: CartState,
  { dish, restaurant }: CatalogueEntry,
  args: EditArgs,
): string {
  const [was, is] = [quantityOf(before, dish.id), quantityOf(after, dish.id)];
  const replaced = before.lines.find((line) => line.dish.id === args.replace_dish_id);

  const swappedOnlyDish = replaced !== undefined && allLines(before).length === 1;
  if (before.restaurant && before.restaurant.id !== restaurant.id && !swappedOnlyDish) {
    const limit = before.capPaise === null ? "" : " and its spending limit";
    return `Cleared the ${before.restaurant.name} cart${limit}, then added ${is} x ${dish.name}.`;
  }
  if (replaced && replaced.dish.id !== dish.id) {
    return `Swapped ${replaced.quantity} x ${replaced.dish.name} for ${is} x ${dish.name}.`;
  }
  if (is === 0) {
    return `Removed ${dish.name}${allLines(after).length === 0 ? ", so the cart is now empty" : ""}.`;
  }
  if (was === 0) return `Added ${is} x ${dish.name}.`;
  return was === is ? `${dish.name} stays at ${is}.` : `Changed ${dish.name} from ${was} to ${is}.`;
}
