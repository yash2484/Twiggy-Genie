import { randomUUID } from "node:crypto";
import type { StepData, SuggestedDish, TurnMetrics } from "@/contract/chat";
import type { Cart, Order, Quote } from "@/contract/tools";
import type { GenieChunk } from "@/server/agent/reply-writer";
import type { IntentRow } from "../tests/conformance/oracle/dataset";

/** One message and everything that came back, as a browser would have received it. */
export interface Exchange {
  said: string;
  reply: string;
  steps: StepData[];
  suggested: SuggestedDish[];
  quote: Quote | null;
  order: Order | null;
  choices: string[];
  offline: boolean;
  metrics: TurnMetrics | null;
  ms: number;
}

/** A person with a fresh account who talks to Genie through the public API, like any client. */
export class Diner {
  readonly #conversationId = randomUUID();
  #lastReply: string | null = null;

  private constructor(
    private readonly baseUrl: string,
    private readonly token: string,
  ) {}

  static async arrive(baseUrl: string, profile: IntentRow["profile"]): Promise<Diner> {
    const response = await fetch(new URL("/api/eval/token", baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(profile),
    });
    if (!response.ok) throw new Error(`Token endpoint answered ${response.status}`);
    const { token } = (await response.json()) as { token: string };
    return new Diner(baseUrl, token);
  }

  async #get<T>(path: string): Promise<T> {
    const response = await fetch(new URL(path, this.baseUrl), {
      headers: { authorization: `Bearer ${this.token}` },
    });
    if (!response.ok) throw new Error(`${path} answered ${response.status}`);
    return (await response.json()) as T;
  }

  cart = () => this.#get<Cart>("/api/cart");
  orders = async () => (await this.#get<{ orders: Order[] }>("/api/orders")).orders;

  async say(text: string): Promise<Exchange> {
    const startedAt = performance.now();
    const response = await fetch(new URL("/api/chat", this.baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.token}` },
      body: JSON.stringify({
        conversation_id: this.#conversationId,
        message: { id: randomUUID(), text },
        reply_to: this.#lastReply,
      }),
    });
    if (!response.ok) throw new Error(`Chat answered ${response.status}: ${await response.text()}`);
    const chunks = parseStream(await response.text());
    const exchange = toExchange(text, chunks, Math.round(performance.now() - startedAt));
    for (const chunk of chunks) {
      if (chunk.type === "start") this.#lastReply = chunk.messageId ?? null;
    }
    return exchange;
  }
}

/** Server-sent events: one JSON chunk per `data:` line, ending with `[DONE]`. */
export function parseStream(body: string): GenieChunk[] {
  return body
    .split("\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
    .map((line) => JSON.parse(line.slice("data: ".length)) as GenieChunk);
}

export function toExchange(said: string, chunks: GenieChunk[], ms: number): Exchange {
  const exchange: Exchange = {
    said,
    reply: "",
    steps: [],
    suggested: [],
    quote: null,
    order: null,
    choices: [],
    offline: false,
    metrics: null,
    ms,
  };
  for (const chunk of chunks) {
    switch (chunk.type) {
      case "text-delta":
        exchange.reply += chunk.delta;
        break;
      case "text-end":
        exchange.reply += "\n";
        break;
      case "data-step":
        if (chunk.data.status !== "running") exchange.steps.push(chunk.data);
        break;
      case "data-dishes":
        exchange.suggested.push(...chunk.data.dishes);
        break;
      case "data-choices":
        exchange.choices = chunk.data.options;
        break;
      case "data-offline":
        exchange.offline = true;
        break;
      case "data-ticket":
        if (chunk.data.kind === "quote") exchange.quote = chunk.data.quote;
        if (chunk.data.kind === "order") exchange.order = chunk.data.order;
        break;
      case "error":
        throw new Error(`Stream failed: ${chunk.errorText}`);
      case "finish":
        exchange.metrics = chunk.messageMetadata?.metrics ?? null;
        break;
    }
  }
  exchange.reply = exchange.reply.trim();
  return exchange;
}
