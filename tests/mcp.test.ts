import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { DrizzleQueryError, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DELETE, GET, OPTIONS, POST } from "@/app/mcp/route";
import {
  SEEN_CART_VERSION,
  TOOL_NAMES,
  type ToolInput,
  type ToolName,
  type ToolOutput,
} from "@/contract/tools";
import { commerce } from "@/server/commerce";
import { accessTokens } from "@/server/db/schema";
import { issueToken } from "@/server/identity/tokens";
import { customer, newRestaurant, seedCatalogue } from "./support/commerce";
import { createTestDb } from "./support/db";
import { hosting, newFriend } from "./support/group";
import { bearer, ORIGIN, setTestEnvironment } from "./support/http";
import { newUser } from "./support/users";

setTestEnvironment();
const { db, pool } = createTestDb();
beforeAll(() => seedCatalogue(db));
afterAll(() => pool.end());

const ENDPOINT = `${ORIGIN}/mcp`;

/** Hands the SDK client's HTTP requests straight to the Next.js route handlers. */
const throughRoute = (async (url: string | URL, init?: RequestInit) => {
  const request = new Request(url, init);
  if (request.method === "GET") return GET(request);
  if (request.method === "DELETE") return DELETE(request);
  return POST(request);
}) as typeof fetch;

async function connect(token: string, mode: "auto" | "legacy" = "auto") {
  const client = new Client(
    { name: "twiggy-tests", version: "1.0.0" },
    { versionNegotiation: { mode } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL(ENDPOINT), {
      authProvider: { token: async () => token },
      fetch: throughRoute,
    }),
  );
  // Once the tools are listed, the client checks every result against the advertised schema.
  const { tools } = await client.listTools();
  const text = (result: { content: { type: string; text?: string }[] }) =>
    result.content.map((part) => part.text ?? "").join("\n");
  return {
    client,
    tools,
    async call<T extends ToolName>(name: T, args: ToolInput<T>) {
      const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
      if (result.isError) throw new Error(text(result));
      return { data: result.structuredContent as ToolOutput<T>, text: text(result) };
    },
    async refused(name: string, args: Record<string, unknown>) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toBeUndefined();
      return JSON.parse(text(result)) as { code: string; message: string; details: object };
    },
  };
}

describe.each(["auto", "legacy"] as const)("MCP client in %s mode", (mode) => {
  it("lists exactly the eight tools with schemas and hints", async () => {
    const { client, tools } = await connect((await newUser(db)).token, mode);
    expect(tools.map((tool) => tool.name)).toEqual([...TOOL_NAMES]);
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.outputSchema?.type).toBe("object");
      expect(tool.annotations?.readOnlyHint).toBeTypeOf("boolean");
    }
    expect(client.getInstructions()).toMatch(/wait for a clear yes/);
    // Proves that the two modes really exercise two protocol generations.
    const version = client.getNegotiatedProtocolVersion() ?? "";
    expect(version >= "2026-07-28").toBe(mode === "auto");
  });

  it("goes from search to a cancelled order", async () => {
    const { call } = await connect((await newUser(db, { diet: "veg" })).token, mode);

    const search = await call("search_restaurants", { query: "masala dosa" });
    expect(search.data.total_dishes).toBeGreaterThan(0);
    const found = search.data.restaurants[0]?.dishes[0]?.dish_id ?? "missing";
    expect(search.text).toContain(found);

    const menu = await call("get_menu", { restaurant_id: "R001" });
    expect(menu.data.dishes).toHaveLength(25);
    expect(menu.text).toContain("D0001");

    const added = await call("add_to_cart", { dish_id: "D0001", quantity: 2 });
    expect(added.data.total).toBe(686);
    const cart = await call("view_cart", {});
    expect(cart.data.items).toEqual(added.data.items);
    expect(cart.text).toContain("D0001");

    const quote = await call("preview_order", {});
    expect(quote.text).toContain(quote.data.confirmation_id);
    const placed = await call("place_order", { confirmation_id: quote.data.confirmation_id });
    const orderId = placed.data.order?.order_id ?? "missing";
    expect(placed.text).toContain(orderId);

    expect((await call("track_order", {})).data).toMatchObject({
      order_id: orderId,
      status: "PLACED",
    });
    const cancelled = await call("cancel_order", { order_id: orderId });
    expect(cancelled.data.status).toBe("CANCELLED");
    expect(cancelled.text).toContain(orderId);
  });

  it("hands over the second confirmation id above ₹2,000", async () => {
    const { call } = await connect((await newUser(db)).token, mode);
    await call("add_to_cart", { dish_id: "D0001", quantity: 6 });
    const quote = await call("preview_order", {});
    const asked = await call("place_order", { confirmation_id: quote.data.confirmation_id });
    const next = asked.data.next_confirmation?.confirmation_id ?? "missing";
    expect(asked.data.order).toBeNull();
    expect(asked.text).toContain(next);
    expect((await call("place_order", { confirmation_id: next })).data.status).toBe("placed");
  });

  it("returns refusals and bad arguments as JSON with a code", async () => {
    const { token } = await newUser(db, { allergens: ["tree_nut"] });
    const { refused } = await connect(token, mode);
    expect(await refused("add_to_cart", { dish_id: "D0003" })).toMatchObject({
      code: "ALLERGEN_CONFLICT",
      details: { allergens: ["tree_nut"] },
    });
    expect(await refused("add_to_cart", { dish_id: "D0001", quantity: -1 })).toMatchObject({
      code: "INVALID_INPUT",
      message: expect.stringContaining("quantity"),
    });
    expect(await refused("get_menu", {})).toMatchObject({ code: "INVALID_INPUT" });
  });
});

describe("tool arguments", () => {
  it("refuses a request that is too large, and ids no order could have", async () => {
    const { token } = await newUser(db);
    const response = await POST(
      new Request(ENDPOINT, {
        method: "POST",
        headers: { ...bearer(token), "content-type": "application/json" },
        body: JSON.stringify({ pad: "x".repeat(1e6) }),
      }),
    );
    expect(response.status).toBe(413);
    const { client } = await connect(token);
    for (const order_id of ["TG\u0000", "T".repeat(1e4)]) {
      const result = await client.callTool({ name: "track_order", arguments: { order_id } });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).toContain("INVALID_INPUT");
      expect(JSON.stringify(result).length).toBeLessThan(1000);
    }
  });

  it("lets a client tie its permissions to the cart it saw", async () => {
    const { client, call } = await connect((await newUser(db)).token);
    const [elsewhere] = (await newRestaurant(db)).dishIds;
    await call("add_to_cart", { dish_id: "D0001" });
    const replace = (version: number) =>
      client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: elsewhere, replace_cart: true },
        _meta: { [SEEN_CART_VERSION]: version },
      });
    expect((await replace(99)).isError).toBe(true);
    expect((await call("view_cart", {})).data.items).toMatchObject([{ dish_id: "D0001" }]);
    expect((await replace(1)).isError).toBeFalsy();
    expect((await call("view_cart", {})).data.items).toMatchObject([{ dish_id: elsewhere }]);
  });

  it("names the ones a tool does not have, so nobody trusts a limit that was not kept", async () => {
    const { client, call } = await connect((await newUser(db)).token);
    const search = async (args: Record<string, unknown>) => {
      const result = await client.callTool({ name: "search_restaurants", arguments: args });
      return result as { structuredContent: { warnings: string[] }; content: { text: string }[] };
    };
    const { structuredContent, content } = await search({ price_max: 100, vegetarian: true });
    expect(structuredContent.warnings).toHaveLength(1);
    expect(structuredContent.warnings[0]).toMatch(
      /Ignored "price_max", "vegetarian": .*rest of the call was applied.*max_price/,
    );
    expect(content[0]?.text).toContain('Ignored "price_max", "vegetarian"');
    expect((await search({ max_price: 100 })).structuredContent.warnings).toEqual([]);

    const many = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`${i}`.repeat(99), 1]));
    expect((await search(many)).structuredContent.warnings.join().length).toBeLessThan(700);
    expect((await call("view_cart", {})).data.warnings).toEqual([]);
  });

  it("cannot select another user or change the profile", async () => {
    const [victim, attacker] = [await newUser(db), await newUser(db, { allergens: ["tree_nut"] })];
    await (await connect(victim.token)).call("add_to_cart", { dish_id: "D0001" });
    const { client, refused } = await connect(attacker.token);
    const view = await client.callTool({
      name: "view_cart",
      arguments: { user_id: victim.userId, userId: victim.userId },
    });
    expect(view.structuredContent).toMatchObject({ items: [] });
    const loosened = { dish_id: "D0003", allergens: [], diet: "nonveg" };
    expect((await refused("add_to_cart", loosened)).code).toBe("ALLERGEN_CONFLICT");
  });
});

describe("unexpected errors", () => {
  it("stay generic for the caller and out of the log's arguments", async () => {
    const { token } = await newUser(db);
    const { refused } = await connect(token);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      // What Drizzle throws when the database goes away. Its own message repeats the parameters.
      const failed = new DrizzleQueryError("select 1", ["cnf_private"], new Error("Lost it"));
      vi.spyOn(commerce, "place_order").mockRejectedValueOnce(failed);
      const error = await refused("place_order", { confirmation_id: "cnf_private" });
      expect(error).toEqual({
        code: "INTERNAL",
        message: "Something went wrong on our side.",
        details: {},
      });
      expect(log).toHaveBeenCalledOnce();
      const logged = JSON.stringify(log.mock.calls);
      expect(logged).toContain("place_order");
      expect(logged).toContain("Lost it");
      expect(logged).not.toContain("cnf_private");
      expect(logged).not.toContain(token);
    } finally {
      log.mockRestore();
    }
  });
});

describe("HTTP layer", () => {
  const listTools = (headers: Record<string, string>) =>
    POST(
      new Request(ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }),
    );

  it("answers 401 with a challenge for missing, malformed, unknown, expired and revoked tokens", async () => {
    const { userId, token } = await newUser(db);
    expect((await listTools(bearer(token))).status).toBe(200);
    const expired = await issueToken(db, { userId, purpose: "genie", now: new Date(0) });
    await db
      .update(accessTokens)
      .set({ revokedAt: new Date() })
      .where(eq(accessTokens.userId, userId));

    const attempts: Record<string, string>[] = [
      {},
      { authorization: token },
      { authorization: "Bearer" },
      { authorization: `Basic ${token}` },
      bearer("garbage"),
      bearer("twg_unknown"),
      bearer(expired.token),
      bearer(token),
    ];
    for (const headers of attempts) {
      const response = await listTools(headers);
      expect(response.status, JSON.stringify(headers)).toBe(401);
      expect(response.headers.get("www-authenticate")).toMatch(/^Bearer /);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(await response.text()).not.toContain(token);
    }
  });

  it("lets browser tools call it from any origin, without cookies", async () => {
    const preflight = OPTIONS(
      new Request(ENDPOINT, {
        method: "OPTIONS",
        headers: {
          origin: "http://localhost:6274",
          "access-control-request-method": "POST",
          "access-control-request-headers": "authorization,content-type,mcp-protocol-version",
        },
      }),
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-headers")).toBe(
      "authorization,content-type,mcp-protocol-version",
    );
    const response = await listTools(bearer((await newUser(db)).token));
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-credentials")).toBeNull();
    expect(response.headers.get("access-control-expose-headers")).toMatch(/www-authenticate/i);
  });
});

describe("a group order over MCP", () => {
  it("shows the host their friends' dishes in the cart, the quote and the order", async () => {
    const { userId, token } = await newUser(db);
    const { call, tools } = await connect(token);
    await call("add_to_cart", { dish_id: "D0001" });
    const code = await hosting(customer(db, userId)).open();
    await (await newFriend(db, code, 'Asha "K"')).pick("D0002", 2);

    const cart = await call("view_cart", {});
    expect(cart.data.items).toMatchObject([
      { dish_id: "D0001", quantity: 1 },
      { dish_id: "D0002", quantity: 2, for: 'Asha "K"' },
    ]);
    // Quoted and escaped, so a name cannot pass for a sentence of ours.
    expect(cart.text).toMatch(/2 x D0002 .*\(for "Asha \\"K\\""\)/);

    const quote = await call("preview_order", {});
    expect(quote.data.items).toEqual(cart.data.items);
    const { confirmation_id } = quote.data;
    const { order } = (await call("place_order", { confirmation_id })).data;
    expect(order?.items[1]).toMatchObject({ dish_id: "D0002", for: 'Asha "K"' });
    expect(order?.total).toBe(cart.data.total);
    expect(tools).toHaveLength(8);
  });
});
