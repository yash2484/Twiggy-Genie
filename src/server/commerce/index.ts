import { type ToolArgs, type ToolName, type ToolOutput, toolContract } from "@/contract/tools";
import { viewCart } from "./cart";
import { addToCart } from "./cart-edit";
import { placeOrder, previewOrder } from "./checkout";
import type { CommerceContext } from "./context";
import { getMenu } from "./menu";
import { cancelOrder, trackOrder } from "./orders";
import { searchRestaurants } from "./search";

export { cartVersion } from "./cart";
export type { CommerceContext } from "./context";
export { closeGroup, openGroup, removeFriend, viewGroup } from "./group";
export { findInvitation, joinGroup, pickDish, viewJoinedGroup } from "./join";
export { listOrders, orderSinceQuote } from "./orders";

/**
 * One function per tool. MCP and REST only parse input and shape responses around these. Each
 * takes arguments already parsed by the contract and throws `CommerceError` when it refuses.
 */
export const commerce: {
  [T in ToolName]: (ctx: CommerceContext, args: ToolArgs<T>) => Promise<ToolOutput<T>>;
} = {
  search_restaurants: searchRestaurants,
  get_menu: getMenu,
  add_to_cart: addToCart,
  view_cart: viewCart,
  preview_order: previewOrder,
  place_order: placeOrder,
  track_order: trackOrder,
  cancel_order: cancelOrder,
};

/** Parses raw input with the tool's own schema first, so MCP and REST accept the same things. */
export function callTool<T extends ToolName>(
  name: T,
  ctx: CommerceContext,
  input: unknown,
): Promise<ToolOutput<T>> {
  return commerce[name](ctx, toolContract[name].input.parse(input) as ToolArgs<T>);
}

/**
 * The same search for the website, with every matching dish instead of the best five. A kitchen
 * lists one dish several times, and the page needs all of them to show them as one.
 */
export function searchEveryDish(
  ctx: CommerceContext,
  input: unknown,
): Promise<ToolOutput<"search_restaurants">> {
  const args = toolContract.search_restaurants.input.parse(input);
  return searchRestaurants(ctx, args, Number.POSITIVE_INFINITY);
}
