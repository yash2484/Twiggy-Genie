/**
 * Every refusal the commerce service can give. Codes are part of the public contract: Genie, the
 * REST API and external MCP clients all branch on them, so they change only deliberately.
 */
export const ERROR_CODES = [
  "INVALID_INPUT",
  "PROFILE_REQUIRED",
  "RESTAURANT_NOT_FOUND",
  "DISH_NOT_FOUND",
  "DISH_NOT_IN_CART",
  "ORDER_NOT_FOUND",
  "RESTAURANT_CLOSED",
  "OUT_OF_DELIVERY_AREA",
  "DIET_CONFLICT",
  "ALLERGEN_CONFLICT",
  "BUDGET_EXCEEDED",
  "DIFFERENT_RESTAURANT",
  "QUANTITY_LIMIT",
  "CART_EMPTY",
  /** Unknown and belonging-to-someone-else look identical, so ids cannot be probed. */
  "CONFIRMATION_NOT_FOUND",
  "CONFIRMATION_EXPIRED",
  "CONFIRMATION_USED",
  /** The cart, profile, price or availability changed after the quote was issued. */
  "CONFIRMATION_STALE",
  "ORDER_NOT_CANCELLABLE",
  /** Unknown, expired, closed and already ordered look identical, so codes cannot be probed. */
  "GROUP_NOT_FOUND",
  /** The host's cart has no restaurant for friends to pick from. */
  "GROUP_NEEDS_CART",
  "GROUP_NOT_JOINED",
  "GROUP_FULL",
  /** The host opened their own link. */
  "OWN_GROUP",
  "FRIEND_NOT_FOUND",
  /** One code for diet and allergies, because telling them apart would tell the host which. */
  "FRIEND_RULES_CONFLICT",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type ErrorDetails = Record<string, string | number | boolean | string[] | null>;

export class CommerceError extends Error {
  readonly code: ErrorCode;
  readonly details: ErrorDetails;

  /** `message` is shown to people and models: say what happened and what to do next. */
  constructor(code: ErrorCode, message: string, details: ErrorDetails = {}) {
    super(message);
    this.name = "CommerceError";
    this.code = code;
    this.details = details;
  }

  toJSON() {
    return { code: this.code, message: this.message, details: this.details };
  }
}
