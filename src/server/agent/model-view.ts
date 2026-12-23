import type { Cart, Dish, Issue, Order, ToolName, ToolOutput } from "@/contract/tools";
import type { ToolRefusal } from "./toolbox";

/**
 * What the model reads instead of raw tool JSON. It is a fraction of the tokens, and it is where
 * confirmation ids are left out: the model never sees one, so it cannot leak or reuse one.
 */

function dishLine(dish: Dish): string {
  const allergens = [...dish.allergens, ...dish.inferred_allergens];
  const facts = [
    `₹${dish.price}`,
    `${dish.eta_minutes} min`,
    `spice ${dish.spice_level}/5`,
    dish.jain_friendly ? `${dish.veg_type}, jain` : dish.veg_type,
    `rated ${dish.rating}`,
    allergens.length > 0 ? `lists ${allergens.join(", ")}` : "no allergens listed",
  ];
  const blocked = dish.orderable
    ? ""
    : ` | CANNOT ORDER: ${dish.blocked_reasons.map((reason) => reason.code).join(", ")}`;
  return `[${dish.dish_id}] ${dish.name} | ${facts.join(" | ")}${blocked}`;
}

/**
 * Says that a dish is a friend's, without the name. Friends type their own names, and this text
 * also goes into Genie's system prompt, where a name could pass for an instruction.
 */
const whose = (item: { for?: string }) => (item.for === undefined ? "" : " (a friend's)");

export function issueView({ code, message, dish_id }: Issue): string {
  return code === "FRIEND_RULES_CONFLICT"
    ? `A friend's [${dish_id}] no longer fits their food rules. Only that friend can change it.`
    : message;
}

export function cartView(cart: Cart): string {
  if (cart.items.length === 0) return "Cart is empty.";
  const lines = cart.items.map(
    (item) =>
      `${item.quantity} x [${item.dish_id}] ${item.name} = ₹${item.line_total}${whose(item)}`,
  );
  const shared = cart.items.some((item) => item.for !== undefined);
  const covers = shared ? " for the user's own dishes" : "";
  const limit = cart.budget.limit === null ? "no limit" : `limit ₹${cart.budget.limit}${covers}`;
  const issues = cart.issues.map((issue) => `Problem: ${issueView(issue)}`);
  return [
    `Cart at ${cart.restaurant?.name}: ${lines.join("; ")}`,
    `Total ₹${cart.total}, ${limit}, about ${cart.eta_minutes} min`,
    ...issues,
  ].join("\n");
}

export function orderView(order: Order): string {
  const items = order.items
    .map((item) => `${item.quantity} x ${item.name}${whose(item)}`)
    .join(", ");
  return `Order ${order.order_id} from ${order.restaurant_name}: ${items}. ₹${order.total}. Status ${order.status}. ${order.cancellable ? "Can" : "Cannot"} be cancelled.`;
}

export function resultView<T extends ToolName>(tool: T, output: ToolOutput<T>): string {
  switch (tool) {
    case "search_restaurants": {
      const result = output as ToolOutput<"search_restaurants">;
      const excluded = Object.entries(result.excluded)
        .filter(([, n]) => n > 0)
        .map(([reason, n]) => `${n} by ${reason}`);
      const summary = `${result.total_dishes} orderable dishes at ${result.total_restaurants} restaurants in ${result.city}.${excluded.length > 0 ? ` Left out: ${excluded.join(", ")}.` : ""}`;
      const blocks = result.restaurants.map((restaurant) =>
        [
          `${restaurant.restaurant_id} ${restaurant.name} (${restaurant.cuisine}, rated ${restaurant.rating}${restaurant.is_open ? "" : ", CLOSED"})`,
          ...restaurant.dishes.map((dish) => `  ${dishLine(dish)}`),
        ].join("\n"),
      );
      return [summary, ...result.warnings, ...blocks].join("\n");
    }
    case "get_menu": {
      const { restaurant, dishes, warnings } = output as ToolOutput<"get_menu">;
      const header = `${restaurant.restaurant_id} ${restaurant.name} (${restaurant.cuisine}${restaurant.is_open ? "" : ", CLOSED"})`;
      return [header, ...warnings, ...dishes.map(dishLine)].join("\n");
    }
    case "add_to_cart": {
      const cart = output as ToolOutput<"add_to_cart">;
      return `${cart.change}\n${cartView(cart)}`;
    }
    case "view_cart":
      return cartView(output as ToolOutput<"view_cart">);
    case "track_order":
    case "cancel_order":
      return orderView(output as ToolOutput<"track_order">);
    case "preview_order":
    case "place_order":
      throw new Error(`${tool} results are for the host, not the model`);
    default:
      return tool satisfies never;
  }
}

export function refusalView(refusal: ToolRefusal): string {
  return `REFUSED ${refusal.code}: ${refusal.message}`;
}
