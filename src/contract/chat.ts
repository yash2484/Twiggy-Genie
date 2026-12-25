import type { UIMessage } from "ai";
import { z } from "zod";
import type { ErrorCode } from "./errors";
import { plainText } from "./text";
import type { Cart, Dish, Order, Quote, ToolName } from "./tools";

/** One line of the readable tool trace. */
export interface StepData {
  /** One of the eight MCP tools, or a note Genie saved about the user. */
  tool: ToolName | "remember" | "add_allergy";
  label: string;
  status: "running" | "done" | "refused";
  outcome: string | null;
  code: ErrorCode | "INTERNAL" | null;
  ms: number | null;
}

export type SuggestedDish = Dish & { restaurant_id: string; restaurant_name: string };

/** Changes to the live ticket. Sent once and never stored in the conversation. */
export type TicketUpdate =
  | { kind: "cart"; cart: Cart }
  | { kind: "quote"; quote: Quote }
  | { kind: "order"; order: Order }
  /** The quote on the ticket may have become an order that Genie could not load. */
  | { kind: "unsure" };

export interface TurnMetrics {
  model: string | null;
  /** All input, including what came from the cache or was written to it. */
  input_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  output_tokens: number;
  tool_calls: number;
  ms: number;
}

export type GenieData = {
  step: StepData;
  dishes: { dishes: SuggestedDish[] };
  order: { order_id: string };
  /** Tappable answers to the question that ends the message. */
  choices: { options: string[] };
  /** Genie's model did not answer. Browsing and checkout still work. */
  offline: { reason: "unavailable" | "limit" };
  ticket: TicketUpdate;
};

export interface MessageFacts {
  metrics?: TurnMetrics;
  /** Server time. When a stored message was saved, or when the question behind a new reply was. */
  at?: string;
  /** True from the start of a new reply until its end has arrived. Stored messages do not have it. */
  unfinished?: boolean;
}

export type GenieMessage = UIMessage<MessageFacts, GenieData>;

/** The body of `POST /api/chat`. */
export const chatRequestSchema = z.object({
  conversation_id: z.uuid(),
  message: z.object({ id: plainText(64).min(1), text: plainText(1000).trim().min(1) }),
  /** The last Genie message on the user's screen. A "yes" counts only for a question asked there. */
  reply_to: z.string().max(64).nullable(),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;
