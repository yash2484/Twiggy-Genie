import type { ToolInput, ToolName, ToolOutput } from "@/contract/tools";
import { formatRupees, rupeesToPaise } from "@/domain/money";

/** Trace lines are written by code from the real arguments and results, never by the model. */

const rupees = (amount: number) => formatRupees(rupeesToPaise(amount));
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function describeCall<T extends ToolName>(tool: T, input: ToolInput<T>): string {
  switch (tool) {
    case "search_restaurants": {
      const args = input as ToolInput<"search_restaurants">;
      const what = args.query ?? args.cuisine ?? "dishes";
      const limits = [
        args.min_spice !== undefined && args.min_spice >= 3 && "spicy",
        args.max_spice !== undefined && args.max_spice <= 1 && "mild",
        args.max_price !== undefined && `up to ${rupees(args.max_price)}`,
        args.max_eta_minutes !== undefined && `within ${args.max_eta_minutes} min`,
      ].filter(Boolean);
      return `Searched for ${what}${limits.length > 0 ? `, ${limits.join(", ")}` : ""}`;
    }
    case "get_menu":
      return "Read the menu";
    case "add_to_cart": {
      const args = input as ToolInput<"add_to_cart">;
      if (args.replace_dish_id) return "Swapped a dish";
      if (args.mode === "set") return args.quantity === 0 ? "Removed a dish" : "Changed a quantity";
      return "Updated the ticket";
    }
    case "view_cart":
      return "Checked the ticket";
    case "preview_order":
      return "Rechecked everything and got a quote";
    case "place_order":
      return "Placed the order";
    case "track_order":
      return "Checked the order";
    case "cancel_order":
      return "Cancelled the order";
    default:
      return tool satisfies never;
  }
}

/** "Added 1 x Masala Dosa." reads as the end of a line, not as a sentence of its own. */
function changeInWords(change: string): string {
  return (change.charAt(0).toLowerCase() + change.slice(1))
    .replace(/\.$/, "")
    .replace(/ x /g, " × ");
}

const RULED_OUT_BY: Record<keyof ToolOutput<"search_restaurants">["excluded"], string> = {
  closed: "closed kitchens",
  diet: "your diet",
  allergen: "your allergies",
  price: "price",
  eta: "delivery time",
  other_filters: "spice or rating",
};

function nothingFits(excluded: ToolOutput<"search_restaurants">["excluded"]): string {
  const reasons = Object.entries(RULED_OUT_BY)
    .map(([key, words]) => ({ words, n: excluded[key as keyof typeof excluded] }))
    .filter(({ n }) => n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 2)
    .map(({ words, n }) => `${n} by ${words}`);
  return reasons.length > 0 ? `nothing fits, ruled out ${reasons.join(" and ")}` : "nothing fits";
}

export function describeOutcome<T extends ToolName>(tool: T, output: ToolOutput<T>): string {
  switch (tool) {
    case "search_restaurants": {
      const result = output as ToolOutput<"search_restaurants">;
      return result.total_dishes === 0
        ? nothingFits(result.excluded)
        : `${count(result.total_dishes, "dish", "dishes")} at ${count(result.total_restaurants, "restaurant")}`;
    }
    case "get_menu": {
      const { restaurant, dishes } = output as ToolOutput<"get_menu">;
      return `${restaurant.name}, ${dishes.filter((dish) => dish.orderable).length} of ${dishes.length} dishes fit`;
    }
    case "add_to_cart":
      return changeInWords((output as ToolOutput<"add_to_cart">).change);
    case "view_cart": {
      const cart = output as ToolOutput<"view_cart">;
      return cart.items.length === 0 ? "empty" : rupees(cart.total);
    }
    case "preview_order":
      return rupees((output as ToolOutput<"preview_order">).total);
    case "place_order":
      return (output as ToolOutput<"place_order">).order ? "ordered" : "needs a second yes";
    case "track_order":
    case "cancel_order":
      return (output as ToolOutput<"track_order">).status.toLowerCase().replaceAll("_", " ");
    default:
      return tool satisfies never;
  }
}
