import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { GenieMessage } from "@/contract/chat";
import type { ToolInput } from "@/contract/tools";
import type { Allergen } from "@/domain/allergens";
import { CITIES } from "@/domain/cities";
import { DIETS, VEG_TYPES, type VegType } from "@/domain/diet";

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const emptyTextArray = sql`'{}'::text[]`;

export const cityEnum = pgEnum("city", CITIES);
export const dietEnum = pgEnum("diet", DIETS);
export const vegTypeEnum = pgEnum("veg_type", VEG_TYPES);

// ---------------------------------------------------------------------------
// Identity. The first four tables follow Better Auth's core schema.
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  /** Guests try the app without an email. Set by Better Auth's anonymous plugin. */
  isAnonymous: boolean("is_anonymous").notNull().default(false),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: instant("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: instant("access_token_expires_at"),
    refreshTokenExpiresAt: instant("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [index("accounts_user_id_idx").on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: instant("expires_at").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

/** Delivery and safety facts for one user. `version` changes whenever a confirmed quote would. */
export const profiles = pgTable(
  "profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    city: cityEnum("city").notNull(),
    /** Null means we only know the city, so ETAs use the city centre. */
    addressLine: text("address_line"),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    diet: dietEnum("diet").notNull(),
    allergens: text("allergens").array().$type<Allergen[]>().notNull().default(emptyTextArray),
    /** Allergies the user told us about that the catalogue does not label. Always surfaced. */
    unverifiableAllergens: text("unverifiable_allergens").array().notNull().default(emptyTextArray),
    budgetPaise: integer("budget_paise"),
    version: integer("version").notNull().default(1),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [check("profiles_budget_positive", sql`${t.budgetPaise} is null or ${t.budgetPaise} > 0`)],
);

/** Bearer tokens for `/mcp`. Only the SHA-256 digest is stored. */
export const accessTokens = pgTable(
  "access_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    /** eval: minted by /api/eval/token. personal: created by the user. genie: used by our own agent. */
    purpose: text("purpose", { enum: ["eval", "personal", "genie"] }).notNull(),
    label: text("label"),
    expiresAt: instant("expires_at").notNull(),
    revokedAt: instant("revoked_at"),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [index("access_tokens_user_id_idx").on(t.userId)],
);

// ---------------------------------------------------------------------------
// Catalogue. Ids are the dataset's own (R001, D0001).
// ---------------------------------------------------------------------------

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: cityEnum("city").notNull(),
    cuisine: text("cuisine").notNull(),
    /**
     * Kept for provenance only. Some rows carry prompt injections, so this column must never
     * reach a tool result or a model prompt.
     */
    untrustedDescription: text("untrusted_description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: doublePrecision("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: smallint("price_band").notNull(),
  },
  (t) => [
    index("restaurants_city_cuisine_idx").on(t.city, t.cuisine),
    check("restaurants_price_band_range", sql`${t.priceBand} between 1 and 4`),
  ],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: vegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: smallint("spice_level").notNull(),
    /** Exactly what the dataset lists. */
    allergens: text("allergens").array().$type<Allergen[]>().notNull(),
    /** What we add from the dish name, e.g. fish for "Fish Fry". Enforced like a listed one. */
    inferredAllergens: text("inferred_allergens").array().$type<Allergen[]>().notNull(),
    pricePaise: integer("price_paise").notNull(),
    prepMinutes: smallint("prep_minutes").notNull(),
    rating: doublePrecision("rating").notNull(),
  },
  (t) => [
    index("dishes_restaurant_id_idx").on(t.restaurantId),
    check("dishes_spice_range", sql`${t.spiceLevel} between 0 and 5`),
    check("dishes_price_positive", sql`${t.pricePaise} > 0`),
  ],
);

// ---------------------------------------------------------------------------
// Cart, quote, order
// ---------------------------------------------------------------------------

/** One cart per user, holding dishes from one restaurant. `version` changes on every edit. */
export const carts = pgTable(
  "carts",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").references(() => restaurants.id),
    version: integer("version").notNull().default(1),
    /** A tighter limit the user stated for this meal, e.g. "under 300". */
    spendCapPaise: integer("spend_cap_paise"),
    /** The user has explicitly agreed to go over their budget or cap for this cart. */
    overBudgetAccepted: boolean("over_budget_accepted").notNull().default(false),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [check("carts_cap_positive", sql`${t.spendCapPaise} is null or ${t.spendCapPaise} > 0`)],
);

export const cartItems = pgTable(
  "cart_items",
  {
    userId: text("user_id")
      .notNull()
      .references(() => carts.userId, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    addedAt: instant("added_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.dishId] }),
    check("cart_items_quantity_range", sql`${t.quantity} between 1 and 50`),
  ],
);

/** A line as it was quoted. Copied into the order, so later catalogue edits cannot change history. */
export interface QuotedLine {
  dishId: string;
  name: string;
  vegType: VegType;
  allergens: Allergen[];
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  /** Only on a dish a friend picked. The member id is how that friend finds it in the order. */
  friend?: { memberId: string; name: string; spiceLevel: number };
}

/** Why a quote needs a second, separate yes. */
export type ReconfirmReason = "ABOVE_2000" | "OVER_BUDGET";

/**
 * A quote the user can approve. The id is the confirmation id that `place_order` requires. It is
 * single use and only valid for the exact cart and profile versions it was issued for.
 */
export const quotes = pgTable(
  "quotes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cartVersion: integer("cart_version").notNull(),
    profileVersion: integer("profile_version").notNull(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    lines: jsonb("lines").$type<QuotedLine[]>().notNull(),
    totalPaise: integer("total_paise").notNull(),
    prepMinutes: smallint("prep_minutes").notNull(),
    travelMinutes: smallint("travel_minutes").notNull(),
    reconfirmReasons: text("reconfirm_reasons")
      .array()
      .$type<ReconfirmReason[]>()
      .notNull()
      .default(emptyTextArray),
    /** 1 for a fresh preview, 2 for the quote issued after the first yes on a high-value order. */
    stage: smallint("stage").notNull().default(1),
    expiresAt: instant("expires_at").notNull(),
    consumedAt: instant("consumed_at"),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("quotes_user_id_idx").on(t.userId),
    check("quotes_stage_range", sql`${t.stage} in (1, 2)`),
  ],
);

/**
 * The simulator writes the whole schedule when the order is placed. Status is the latest step
 * whose time has passed, so it needs no worker and survives restarts and cold starts.
 */
export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Unique, so the database itself refuses a second order for one confirmation. */
    quoteId: text("quote_id")
      .notNull()
      .references(() => quotes.id),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    lines: jsonb("lines").$type<QuotedLine[]>().notNull(),
    totalPaise: integer("total_paise").notNull(),
    etaMinutes: smallint("eta_minutes").notNull(),
    deliveryCity: cityEnum("delivery_city").notNull(),
    deliveryAddress: text("delivery_address"),
    placedAt: instant("placed_at").notNull(),
    acceptedAt: instant("accepted_at").notNull(),
    preparingAt: instant("preparing_at").notNull(),
    outForDeliveryAt: instant("out_for_delivery_at").notNull(),
    deliveredAt: instant("delivered_at").notNull(),
    cancelledAt: instant("cancelled_at"),
  },
  (t) => [
    uniqueIndex("orders_quote_id_unique").on(t.quoteId),
    index("orders_user_placed_idx").on(t.userId, t.placedAt.desc()),
    check(
      "orders_schedule_ordered",
      sql`${t.placedAt} <= ${t.acceptedAt} and ${t.acceptedAt} <= ${t.preparingAt} and ${t.preparingAt} <= ${t.outForDeliveryAt} and ${t.outForDeliveryAt} <= ${t.deliveredAt}`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Group orders (ADR 7)
// ---------------------------------------------------------------------------

/**
 * A cart shared by link. It is open until `closed_at` or `expires_at`, whichever comes first.
 * Placing the order closes it and sets `order_id`.
 */
export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The secret in the link. Whoever has it can see the restaurant and join. */
    code: text("code").notNull().unique(),
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orderId: text("order_id").references(() => orders.id),
    closedAt: instant("closed_at"),
    expiresAt: instant("expires_at").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("groups_one_open_per_host").on(t.hostId).where(sql`${t.closedAt} is null`),
    check("groups_ordered_is_closed", sql`${t.orderId} is null or ${t.closedAt} is not null`),
  ],
);

export const groupMembers = pgTable(
  "group_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Typed by the friend. Shown to the host, so it must never be used as an instruction. */
    displayName: text("display_name").notNull(),
    joinedAt: instant("joined_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("group_members_group_user_unique").on(t.groupId, t.userId),
    uniqueIndex("group_members_group_name_unique").on(t.groupId, t.displayName),
    index("group_members_user_id_idx").on(t.userId),
    check("group_members_name_length", sql`char_length(${t.displayName}) between 1 and 30`),
  ],
);

/** What friends want from the host's restaurant. Kept out of `cart_items`, which is the host's. */
export const groupPicks = pgTable(
  "group_picks",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => groupMembers.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    addedAt: instant("added_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.dishId] }),
    check("group_picks_quantity_range", sql`${t.quantity} between 1 and 50`),
  ],
);

// ---------------------------------------------------------------------------
// Genie
// ---------------------------------------------------------------------------

/**
 * The one thing a plain "yes" would agree to right now. Only the host writes it, always together
 * with the message that asked it, and every turn clears it unless the host asks again.
 */
export type OpenQuestion = { askedIn: string } & (
  | { kind: "place_order"; confirmationId: string }
  /** Every edit the question names. The permission holds only for the cart it was asked about. */
  | {
      kind: "over_budget" | "replace_cart";
      edits: ToolInput<"add_to_cart">[];
      cartVersion: number;
      /** Their last answer could have meant yes or no, so this is the second time. */
      askedTwice?: true;
    }
  /**
   * Genie asked something only the model can use the answer to. `unasked` was refused in the same
   * reply, which had no room for a second question.
   */
  | {
      kind: "clarify";
      unasked?: { kind: "over_budget" | "replace_cart"; edits: ToolInput<"add_to_cart">[] };
    }
);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    openQuestion: jsonb("open_question").$type<OpenQuestion>(),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [index("conversations_user_updated_idx").on(t.userId, t.updatedAt.desc())],
);

export const messages = pgTable(
  "messages",
  {
    seq: bigserial("seq", { mode: "number" }).primaryKey(),
    id: text("id").notNull(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    /** What the browser renders. */
    parts: jsonb("parts").$type<GenieMessage["parts"]>().notNull(),
    /** What the model is shown on later turns. Dish ids stay in it. Confirmation ids never do. */
    modelText: text("model_text").notNull(),
    /** Set on a user's message when a model was asked to answer it. The daily limits count these. */
    askedModel: boolean("asked_model").notNull().default(false),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("messages_conversation_id_unique").on(t.conversationId, t.id),
    index("messages_created_at_idx").on(t.createdAt),
  ],
);

/** Tastes the user told Genie about, in their words. They steer choices and never loosen a rule. */
export const memories = pgTable(
  "memories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    note: text("note").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("memories_user_note_unique").on(t.userId, t.note)],
);
