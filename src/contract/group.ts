import { z } from "zod";
import type { City } from "@/domain/cities";
import {
  cartItemSchema,
  dishIdSchema,
  dishSchema,
  MAX_QUANTITY_PER_DISH,
  orderSchema,
  restaurantSchema,
} from "./tools";

/**
 * Group orders, for the REST API and the screens. They are not MCP tools: an agent sees friends'
 * dishes in the host's cart, and only a friend can change them.
 */

export const MAX_FRIENDS = 10;
export const MAX_FRIEND_NAME = 30;

/** Control characters, line breaks and marks that reverse the text around a name. */
const HIDDEN_CONTROLS = /[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/u;
const SOMETHING_VISIBLE = /[^\p{C}\p{Z}]/u;

/** Shown to the host and stored as data. Joiners stay allowed, because Indian scripts use them. */
export const friendNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_FRIEND_NAME)
  .refine((name) => !HIDDEN_CONTROLS.test(name), "A name cannot contain control characters.")
  .refine((name) => SOMETHING_VISIBLE.test(name), "A name needs at least one visible character.");

export const joinInputSchema = z.object({ name: friendNameSchema });

export const pickInputSchema = z.object({
  dish_id: dishIdSchema,
  quantity: z.int().min(0).max(MAX_QUANTITY_PER_DISH).describe("The exact quantity. 0 removes"),
});

export const groupCodeSchema = z.object({ code: z.string() });

export const hostGroupSchema = z.object({
  group: z
    .object({
      code: z.string(),
      expires_at: z.iso.datetime(),
      members: z.array(
        z.object({
          id: z.uuid(),
          name: z.string(),
          dish_count: z.int().nonnegative().describe("Portions, so 2 of one dish count as 2"),
        }),
      ),
    })
    .nullable(),
});

/** Everything a friend may know. It has nothing about the host's own dishes or other friends. */
export const joinedGroupSchema = z.object({
  state: z.enum(["open", "ordered"]),
  host_name: z.string().nullable().describe("Null when the host is a guest, who has no name"),
  restaurant: restaurantSchema
    .extend({
      travel_minutes: restaurantSchema.shape.travel_minutes
        .nullable()
        .describe(
          "To the host. Null when it does not deliver there, because a long ride names a city",
        ),
    })
    .nullable()
    .describe("Null while the host's cart is empty"),
  joined_as: z.string().nullable().describe("The caller's name in the group. Null before joining"),
  dishes: z
    .array(dishSchema)
    .describe("The menu, judged by the caller's own food rules. Empty once ordered"),
  mine: z.array(cartItemSchema.omit({ for: true })),
  total: z.number().nonnegative().describe("Sum of the caller's own dishes, in rupees"),
  order: orderSchema
    .pick({ status: true, timeline: true, next_status: true, next_status_in_seconds: true })
    .nullable(),
  warnings: z.array(z.string()).describe("Allergies of the caller that no label covers"),
});

/** What someone sees before they have signed in or set food rules. */
export interface Invitation {
  host_name: string | null;
  restaurant: { name: string; city: City } | null;
}

export type JoinInput = z.input<typeof joinInputSchema>;
export type PickInput = z.input<typeof pickInputSchema>;
export type GroupCode = z.infer<typeof groupCodeSchema>;
export type HostGroup = z.infer<typeof hostGroupSchema>;
export type JoinedGroup = z.infer<typeof joinedGroupSchema>;
