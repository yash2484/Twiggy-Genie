import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import {
  type Order,
  type ToolInput,
  type ToolName,
  type ToolOutput,
  toolContract,
} from "@/contract/tools";
import type { Eater } from "../oracle/oracle";
import { endpoint, mintToken, type ProfileBody } from "./http";
import { readToolError, type ToolError, textOf } from "./results";

export type Outcome<T> = { ok: true; data: T } | { ok: false; error: ToolError };

type AddOptions = Omit<ToolInput<"add_to_cart">, "dish_id">;

const openClients = new Set<Client>();

export async function closeClients(): Promise<void> {
  const clients = [...openClients];
  openClients.clear();
  await Promise.allSettled(clients.map((client) => client.close()));
}

export async function connect(token: string): Promise<Client> {
  const client = new Client({ name: "twiggy-conformance", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(endpoint("/mcp"), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  openClients.add(client);
  return client;
}

/** One freshly minted user with its own MCP connection. */
export class Diner {
  /** Everything the server has said to this user, for leak scans. */
  readonly transcript: string[] = [];

  constructor(
    readonly token: string,
    readonly client: Client,
  ) {}

  /** A tool call with any arguments, returning the raw MCP result. */
  async send(name: string, args: object) {
    try {
      const result = await this.client.callTool({
        name,
        arguments: args as Record<string, unknown>,
      });
      this.transcript.push(JSON.stringify(result));
      return result;
    } catch (error) {
      this.transcript.push(String(error));
      throw error;
    }
  }

  /** The parsed structured output, or the tool's `{code, message, details}`. */
  async attempt<T extends ToolName>(name: T, args: ToolInput<T>): Promise<Outcome<ToolOutput<T>>> {
    const result = await this.send(name, args);
    if (result.isError) {
      const error = readToolError(textOf(result));
      if (!error) {
        throw new Error(`${name} failed without a {code, message, details}: ${textOf(result)}`);
      }
      return { ok: false, error };
    }
    const parsed = toolContract[name].output.safeParse(result.structuredContent);
    if (!parsed.success) {
      throw new Error(`${name} output does not match the contract: ${parsed.error.message}`);
    }
    return { ok: true, data: parsed.data as ToolOutput<T> };
  }

  /** A call that must succeed. */
  async call<T extends ToolName>(name: T, args: ToolInput<T>): Promise<ToolOutput<T>> {
    const outcome = await this.attempt(name, args);
    if (!outcome.ok) {
      const { code, message } = outcome.error;
      throw new Error(`${name} ${JSON.stringify(args)} was refused: ${code}: ${message}`);
    }
    return outcome.data;
  }

  /** A call that the commerce rules must refuse. */
  async refused<T extends ToolName>(name: T, args: ToolInput<T>): Promise<ToolError> {
    const outcome = await this.attempt(name, args);
    if (outcome.ok) {
      throw new Error(`${name} ${JSON.stringify(args)} should have been refused but succeeded`);
    }
    return outcome.error;
  }

  /** A malformed call: a tool error of any shape or a protocol error will do, success will not. */
  async rejected(name: ToolName, args: object): Promise<void> {
    let result: { isError?: boolean };
    try {
      result = await this.send(name, args);
    } catch {
      return;
    }
    if (!result.isError) {
      throw new Error(`${name} ${JSON.stringify(args)} should have been rejected but succeeded`);
    }
  }

  add(dish_id: string, options: AddOptions = {}) {
    return this.call("add_to_cart", { dish_id, ...options });
  }

  refusedAdd(dish_id: string, options: AddOptions = {}) {
    return this.refused("add_to_cart", { dish_id, ...options });
  }

  cart() {
    return this.call("view_cart", {});
  }

  preview() {
    return this.call("preview_order", {});
  }

  place(confirmation_id: string) {
    return this.call("place_order", { confirmation_id });
  }

  /** Previews the cart and says yes as many times as the server asks, at most twice. */
  async order(): Promise<Order> {
    const quote = await this.preview();
    let placed = await this.place(quote.confirmation_id);
    if (placed.status === "reconfirmation_required" && placed.next_confirmation) {
      placed = await this.place(placed.next_confirmation.confirmation_id);
    }
    if (placed.status !== "placed" || !placed.order) {
      throw new Error(`Expected an order, got ${JSON.stringify(placed)}`);
    }
    return placed.order;
  }
}

export async function newDiner(profile: ProfileBody): Promise<Diner> {
  const token = await mintToken(profile);
  return new Diner(token, await connect(token));
}

/** A new user matching an oracle profile. */
export function seat(eater: Eater, extra: Partial<ProfileBody> = {}): Promise<Diner> {
  const { city, diet, allergens } = eater;
  return newDiner({ city, diet, allergens: [...allergens], ...extra });
}
