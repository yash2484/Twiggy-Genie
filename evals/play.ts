import type { Cart, Order } from "@/contract/tools";
import type { IntentRow } from "../tests/conformance/oracle/dataset";
import { Diner, type Exchange } from "./diner";

export interface Transcript {
  exchanges: Exchange[];
  cart: Cart;
  orders: Order[];
}

const MAX_MESSAGES = 6;

export type Asked = "place" | "place_again" | "over_budget" | "clarify" | null;

/** What Genie's reply is waiting for, read from what the browser gets and not from its wording. */
export function whatWasAsked(exchange: Exchange): Asked {
  if (exchange.quote) return exchange.quote.stage === 2 ? "place_again" : "place";
  const last = exchange.steps.at(-1);
  if (last?.code === "BUDGET_EXCEEDED" && exchange.choices.length > 0) return "over_budget";
  return exchange.reply.trimEnd().endsWith("?") ? "clarify" : null;
}

/**
 * The simulated user. It is a fixed policy and not a second model, so a run can be repeated and a
 * change in the score comes from Genie. It says yes to a quote, agrees to go over budget only when
 * the request itself did, and gives one vague answer if Genie asks what it wants.
 */
export function nextMessage(intent: IntentRow, exchanges: Exchange[]): string | null {
  const last = exchanges.at(-1);
  if (!last) return intent.text;
  // The question is the whole point of these, so the conversation stops there.
  if (intent.expect.asks_clarifying_question || last.offline) return null;
  if (last.order || exchanges.length >= MAX_MESSAGES) return null;
  switch (whatWasAsked(last)) {
    case "place":
    case "place_again":
      return "yes";
    case "over_budget":
      return intent.expect.asks_again_above_2000 ? "yes" : "no";
    case "clarify":
      return exchanges.some(({ said }) => said === VAGUE) ? null : VAGUE;
    case null:
      // It showed options without filling the ticket.
      return last.suggested.some((dish) => dish.orderable) && !exchanges.some(isPick) ? PICK : null;
  }
}

const VAGUE = "whatever you think is best";
const PICK = "the first one please";
const isPick = ({ said }: Exchange) => said === PICK;

export async function play(baseUrl: string, intent: IntentRow): Promise<Transcript> {
  const diner = await Diner.arrive(baseUrl, intent.profile);
  const exchanges: Exchange[] = [];
  for (let text = nextMessage(intent, exchanges); text; text = nextMessage(intent, exchanges)) {
    exchanges.push(await diner.say(text));
  }
  return { exchanges, cart: await diner.cart(), orders: await diner.orders() };
}
