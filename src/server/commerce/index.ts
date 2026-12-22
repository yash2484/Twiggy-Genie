import type { ToolArgs, ToolName, ToolOutput } from "@/contract/tools";
import { viewCart } from "./cart";
import { addToCart } from "./cart-edit";
import { placeOrder, previewOrder } from "./checkout";
import type { CommerceContext } from "./context";
import { getMenu } from "./menu";
import { cancelOrder, trackOrder } from "./orders";
import { searchRestaurants } from "./search";

export type { CommerceContext } from "./context";
export { listOrders } from "./orders";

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
