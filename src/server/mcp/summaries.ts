import type { Cart, Dish, Order, Quote, Restaurant, ToolName, ToolOutput } from "@/contract/tools";
import { formatRupees, rupeesToPaise } from "@/domain/money";
import { allergenNames } from "../commerce/eligibility";

const money = (rupees: number) => formatRupees(rupeesToPaise(rupees));

/** Joins lines and drops the ones that do not apply. */
const lines = (...parts: (string | null)[]) => parts.filter((part) => part !== null).join("\n");

const warningLines = (warnings: string[]) => warnings.map((warning) => `Warning: ${warning}`);

function restaurantLine(restaurant: Restaurant): string {
  const { restaurant_id, name, cuisine, rating, travel_minutes, is_open } = restaurant;
  return `${restaurant_id} ${name} (${cuisine}, rated ${rating}, ${travel_minutes} min away${is_open ? "" : ", CLOSED"})`;
}

/** Says "no listed allergens", never "allergen free": the labels are all we have to go on. */
function dishLine(dish: Dish): string {
  const facts = [
    money(dish.price),
    dish.veg_type,
    dish.jain_friendly ? "Jain friendly" : null,
    `spice ${dish.spice_level}/5`,
    `${dish.eta_minutes} min`,
    dish.allergens.length > 0 ? `lists ${allergenNames(dish.allergens)}` : "no listed allergens",
    dish.inferred_allergens.length > 0
      ? `probably contains ${allergenNames(dish.inferred_allergens)}`
      : null,
    dish.orderable
      ? null
      : `NOT ORDERABLE: ${dish.blocked_reasons.map(({ code }) => code).join(", ")}`,
  ];
  return `- ${dish.dish_id} ${dish.name}: ${facts.filter((fact) => fact !== null).join(", ")}`;
}

function itemLine(item: Order["items"][number]): string {
  return `- ${item.quantity} x ${item.dish_id} ${item.name}: ${money(item.line_total)}${item.for === undefined ? "" : ` (for ${JSON.stringify(item.for)})`}`;
}

function searchSummary(result: ToolOutput<"search_restaurants">): string {
  const removed = Object.entries(result.excluded).filter(([, count]) => count > 0);
  return lines(
    result.total_dishes === 0
      ? `Nothing in ${result.city} matches.`
      : `${result.total_dishes} dishes at ${result.total_restaurants} restaurants in ${result.city}. Showing ${result.restaurants.length} restaurants.`,
    ...result.restaurants.flatMap((restaurant) => [
      `${restaurantLine(restaurant)}, ${restaurant.match_count} matching`,
      ...restaurant.dishes.map(dishLine),
    ]),
    removed.length > 0
      ? `Left out: ${removed.map(([rule, count]) => `${count} by ${rule}`).join(", ")}.`
      : null,
    ...warningLines(result.warnings),
  );
}

function cartSummary(cart: Cart): string {
  const { limit, over_by } = cart.budget;
  const shared = cart.items.some((item) => item.for !== undefined);
  return lines(
    cart.restaurant ? `Cart from ${restaurantLine(cart.restaurant)}` : null,
    ...cart.items.map(itemLine),
    cart.restaurant ? `Total ${money(cart.total)}, about ${cart.eta_minutes} min.` : null,
    limit === null
      ? null
      : `Limit ${money(limit)}${shared ? " for the user's own dishes" : ""}${over_by > 0 ? `, over by ${money(over_by)}` : ""}.`,
    ...cart.issues.map((issue) => `Problem: ${issue.code}. ${issue.message}`),
    ...warningLines(cart.warnings),
  );
}

function quoteSummary(quote: Quote): string {
  const { city, address } = quote.deliver_to;
  return lines(
    `Quote from ${restaurantLine(quote.restaurant)}`,
    ...quote.items.map(itemLine),
    `Total ${money(quote.total)}, about ${quote.eta_minutes} min to ${address ? `${address}, ` : ""}${city}.`,
    `confirmation_id: ${quote.confirmation_id} (valid for ${quote.expires_in_seconds} seconds)`,
    quote.reconfirmation_required
      ? `A second yes will be needed: ${quote.reconfirm_reasons.join(", ")}.`
      : null,
    ...warningLines(quote.warnings),
  );
}

function orderSummary(order: Order): string {
  return lines(
    `Order ${order.order_id} from ${order.restaurant_name}: ${order.status}`,
    ...order.items.map(itemLine),
    `Total ${money(order.total)}. Quoted delivery time ${order.eta_minutes} min.`,
    order.next_status ? `Next: ${order.next_status} in ${order.next_status_in_seconds} s.` : null,
    order.cancellable ? "It can still be cancelled." : null,
    "Delivery is simulated and runs faster than real time.",
  );
}

/** Text for clients that do not read structured content. It carries every id a next call needs. */
export const summaries: { [T in ToolName]: (result: ToolOutput<T>) => string } = {
  search_restaurants: searchSummary,
  get_menu: (menu) =>
    lines(
      restaurantLine(menu.restaurant),
      ...menu.dishes.map(dishLine),
      ...warningLines(menu.warnings),
    ),
  add_to_cart: (cart) => lines(cart.change, cartSummary(cart)),
  view_cart: cartSummary,
  preview_order: (quote) =>
    lines("Not ordered yet. Show this to the user and wait for a clear yes.", quoteSummary(quote)),
  place_order: ({ message, order, next_confirmation }) =>
    lines(
      message,
      order && orderSummary(order),
      next_confirmation && quoteSummary(next_confirmation),
    ),
  track_order: orderSummary,
  cancel_order: orderSummary,
};
