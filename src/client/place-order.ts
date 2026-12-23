import type { Order, Quote } from "@/contract/tools";
import { ApiError, api } from "./api";

export type Placement =
  | { kind: "placed"; order: Order }
  | { kind: "second_yes"; quote: Quote }
  /** Refused before anything was ordered. */
  | { kind: "refused"; message: string; code: string }
  /** The answer got lost. The order may exist, so the user must check before retrying. */
  | { kind: "unknown" };

type PlaceApi = Pick<typeof api, "place" | "order">;

/** The server's own words are for an assistant that holds the second id. This person never saw it. */
const FIRST_YES_LOST =
  "The answer to your first yes got lost. Nothing was ordered. Please review the order again.";

/**
 * A confirmation id works once, so asking again with the same id is always safe: it either places
 * the order the first call never reached, or reports the one it already made.
 */
export async function placeOrder(
  confirmationId: string,
  client: PlaceApi = api,
): Promise<Placement> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await client.place(confirmationId);
      if (result.order) return { kind: "placed", order: result.order };
      if (result.next_confirmation) return { kind: "second_yes", quote: result.next_confirmation };
      return { kind: "unknown" };
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.outcomeUnknown) continue;
      const orderId = error.details.order_id;
      if (error.code === "CONFIRMATION_USED") {
        if (typeof orderId !== "string") {
          return { kind: "refused", message: FIRST_YES_LOST, code: error.code };
        }
        const order = await client.order(orderId).catch(() => null);
        return order ? { kind: "placed", order } : { kind: "unknown" };
      }
      return { kind: "refused", message: error.message, code: error.code };
    }
  }
  return { kind: "unknown" };
}
