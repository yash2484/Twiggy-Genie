import type { ToolArgs, ToolOutput } from "@/contract/tools";
import { travelMinutes } from "@/domain/eta";
import { requireProfile } from "../identity/profiles";
import { dishesAt, requireRestaurant } from "./catalogue";
import type { CommerceContext } from "./context";
import { checkEligibility } from "./eligibility";
import { toDish, toRestaurant } from "./projection";
import { allergenWarnings } from "./warnings";

/** Shows blocked dishes with their reasons, so nobody has to guess why something is missing. */
export async function getMenu(
  ctx: CommerceContext,
  args: ToolArgs<"get_menu">,
): Promise<ToolOutput<"get_menu">> {
  const profile = await requireProfile(ctx.db, ctx.userId);
  const restaurant = await requireRestaurant(ctx.db, args.restaurant_id);
  const menu = await dishesAt(ctx.db, restaurant.id);
  const travel = travelMinutes(restaurant, profile);
  return {
    restaurant: toRestaurant(restaurant, profile),
    dishes: menu.map((dish) =>
      toDish(dish, travel, checkEligibility({ limits: profile, restaurant, dishes: [dish] })),
    ),
    warnings: allergenWarnings(profile.unverifiableAllergens),
  };
}
