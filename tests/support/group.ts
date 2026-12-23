import { eq } from "drizzle-orm";
import { expect } from "vitest";
import { CommerceError } from "@/contract/errors";
import {
  type HostGroup,
  hostGroupSchema,
  type JoinedGroup,
  joinedGroupSchema,
  joinInputSchema,
  pickInputSchema,
} from "@/contract/group";
import {
  closeGroup,
  joinGroup,
  openGroup,
  pickDish,
  removeFriend,
  viewGroup,
  viewJoinedGroup,
} from "@/server/commerce";
import type { Db } from "@/server/db/client";
import { orders } from "@/server/db/schema";
import { profileInputSchema, saveProfile } from "@/server/identity/profiles";
import { type Customer, newCustomer, newRestaurant } from "./commerce";

type Profile = Parameters<typeof newCustomer>[1];

/** The strict schema would drop unknown keys, so equality proves that nothing extra leaked out. */
function checked(view: JoinedGroup): JoinedGroup {
  expect(joinedGroupSchema.parse(view)).toEqual(view);
  return view;
}

export function hosting(host: Customer) {
  return {
    open: async () => (await openGroup(host.ctx)).code,
    close: () => closeGroup(host.ctx),
    remove: (memberId: string) => removeFriend(host.ctx, memberId),
    async view(): Promise<HostGroup["group"]> {
      const view = await viewGroup(host.ctx);
      expect(hostGroupSchema.parse(view)).toEqual(view);
      return view.group;
    },
  };
}

/** Someone with the link, calling the service the way the REST routes do. */
export function guest(user: Customer, code: string) {
  return {
    ...user,
    view: async () => checked(await viewJoinedGroup(user.ctx, code)),
    join: async (name: string) =>
      checked(await joinGroup(user.ctx, code, joinInputSchema.parse({ name }))),
    pick: async (dishId: string, quantity = 1) =>
      checked(await pickDish(user.ctx, code, pickInputSchema.parse({ dish_id: dishId, quantity }))),
  };
}

export async function newFriend(db: Db, code: string, name: string, profile?: Profile) {
  const friend = guest(await newCustomer(db, profile), code);
  await friend.join(name);
  return friend;
}

export async function refusalOf(attempt: Promise<unknown>): Promise<CommerceError> {
  const outcome = await attempt.catch((error: unknown) => error);
  if (outcome instanceof CommerceError) return outcome;
  throw new Error(`Expected a refusal, got ${JSON.stringify(outcome) ?? outcome}`);
}

/** Who picked what, and how many. Null is the host. */
export const lines = (cart: { items: { dish_id: string; quantity: number; for?: string }[] }) =>
  cart.items.map((item) => [item.for ?? null, item.dish_id, item.quantity]);

/** ₹100, ₹200 and ₹300, so a wrong sum cannot look right by accident. */
const MENU: Parameters<typeof newRestaurant>[1] = [
  { name: "Lemon Rice", pricePaise: 10_000 },
  { name: "Dal Makhani", pricePaise: 20_000, allergens: ["dairy"] },
  { name: "Mutton Curry", pricePaise: 30_000, vegType: "nonveg", jainFriendly: false },
];

export function groupFixtures(db: Db) {
  return {
    /** A host with one Lemon Rice on the cart and an open group. */
    async sharedCart(profile?: Profile, menu = MENU) {
      const { restaurantId, dishIds } = await newRestaurant(db, menu);
      const host = await newCustomer(db, profile);
      const [rice, dal, curry] = dishIds as [string, string, string];
      await host.call("add_to_cart", { dish_id: rice });
      const group = hosting(host);
      return { host, group, code: await group.open(), restaurantId, rice, dal, curry };
    },
    ordersOf: (host: Customer) => db.select().from(orders).where(eq(orders.userId, host.userId)),
    changeRules: (user: Customer, rules: object) =>
      saveProfile(
        db,
        user.userId,
        profileInputSchema.parse({ diet: "nonveg", city: "Bengaluru", ...rules }),
      ),
    async place(host: Customer) {
      const { confirmation_id } = await host.call("preview_order", {});
      return host.call("place_order", { confirmation_id });
    },
  };
}
