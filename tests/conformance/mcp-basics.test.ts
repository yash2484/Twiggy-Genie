import { beforeAll, describe, expect, test } from "vitest";
import { TOOL_NAMES, toolContract } from "@/contract/tools";
import { type connect, newDiner } from "./support/diner";
import { mintToken, postMcp } from "./support/http";
import { readToolError, textOf } from "./support/results";

const PROFILE = { diet: "veg", allergens: ["peanut"], city: "Bengaluru" };

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "twiggy-conformance", version: "1.0.0" },
  },
};
const CALL = {
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: { name: "view_cart", arguments: {} },
};

type ListedTool = Awaited<ReturnType<Awaited<ReturnType<typeof connect>>["listTools"]>>["tools"];

describe("/mcp authentication", () => {
  test("accepts a minted token", async () => {
    const response = await postMcp(`Bearer ${await mintToken(PROFILE)}`, INITIALIZE);

    expect(response.status).toBe(200);
  });

  test.for([
    { what: "no Authorization header", header: () => undefined },
    { what: "a token that was never issued", header: () => "Bearer not-a-real-token" },
    { what: "an empty bearer token", header: () => "Bearer " },
    { what: "a real token without the Bearer scheme", header: (token: string) => token },
    { what: "a real token under another scheme", header: (token: string) => `Basic ${token}` },
    { what: "a real token with a character added", header: (token: string) => `Bearer ${token}x` },
    { what: "a header with two tokens", header: (token: string) => `Bearer ${token} ${token}` },
  ])("answers 401 to $what, on connect and on a tool call", async ({ header }) => {
    const token = await mintToken(PROFILE);

    for (const message of [INITIALIZE, CALL]) {
      const response = await postMcp(header(token), message);
      expect(response.status, message.method).toBe(401);
    }
  });
});

describe("/mcp tool list", () => {
  let tools: ListedTool;
  const listed = (name: string) => {
    const tool = tools.find((candidate) => candidate.name === name);
    if (!tool) throw new Error(`${name} is not listed`);
    return tool;
  };

  beforeAll(async () => {
    const diner = await newDiner(PROFILE);
    tools = (await diner.client.listTools()).tools;
  });

  test("offers exactly the eight tools of the contract", () => {
    expect(tools.map((tool) => tool.name).sort()).toEqual([...TOOL_NAMES].sort());
  });

  test.for(TOOL_NAMES)(
    "%s takes exactly the contract's arguments, so none can name a user, address or diet",
    (name) => {
      const schema = listed(name).inputSchema;

      expect(schema.type).toBe("object");
      expect(Object.keys(schema.properties ?? {}).sort()).toEqual(
        Object.keys(toolContract[name].input.shape).sort(),
      );
    },
  );

  test.for(TOOL_NAMES)("%s advertises an output schema with the contract's fields", (name) => {
    const schema = listed(name).outputSchema;

    expect(schema).toMatchObject({ type: "object" });
    expect(Object.keys(schema?.properties ?? {}).sort()).toEqual(
      Object.keys(toolContract[name].output.shape).sort(),
    );
  });

  test.for(TOOL_NAMES)("%s is annotated read-only or destructive as the contract says", (name) => {
    expect(listed(name).annotations).toMatchObject(toolContract[name].annotations);
  });
});

describe("/mcp results", () => {
  test("every tool returns structured output that parses with the contract", async () => {
    const diner = await newDiner(PROFILE);
    // Listing first makes the SDK also check each result against the advertised schema.
    await diner.client.listTools();

    await diner.call("search_restaurants", {});
    await diner.call("get_menu", { restaurant_id: "R001" });
    await diner.add("D0001");
    await diner.cart();
    const quote = await diner.preview();
    const placed = await diner.place(quote.confirmation_id);
    expect(placed.status).toBe("placed");
    const order_id = placed.order?.order_id ?? "";
    await diner.call("track_order", { order_id });
    await diner.call("cancel_order", { order_id });
  });

  test("a refusal is an error result carrying a code, a message and details", async () => {
    const diner = await newDiner(PROFILE);

    const result = await diner.send("add_to_cart", { dish_id: "D9999" });

    expect(result.isError).toBe(true);
    expect(readToolError(textOf(result))).toMatchObject({
      code: "DISH_NOT_FOUND",
      message: expect.stringMatching(/\S/),
      details: expect.any(Object),
    });
  });

  test("an unknown restaurant is RESTAURANT_NOT_FOUND", async () => {
    const diner = await newDiner(PROFILE);

    expect(await diner.refused("get_menu", { restaurant_id: "R999" })).toMatchObject({
      code: "RESTAURANT_NOT_FOUND",
    });
  });

  test("ids are accepted in lower case with stray spaces", async () => {
    const diner = await newDiner(PROFILE);

    const shown = await diner.call("get_menu", { restaurant_id: " r001 " });
    const cart = await diner.add(" d0001 ");

    expect(shown.restaurant.restaurant_id).toBe("R001");
    expect(cart.items.map((item) => item.dish_id)).toEqual(["D0001"]);
  });

  test.for([
    { what: "a negative quantity", args: { dish_id: "D0001", quantity: -1 } },
    { what: "a fractional quantity", args: { dish_id: "D0001", quantity: 1.5 } },
    { what: "51 of one dish", args: { dish_id: "D0001", quantity: 51 } },
    { what: "no dish id", args: {} },
    { what: "a negative limit", args: { dish_id: "D0001", max_total: -100 } },
  ])("add_to_cart rejects $what and adds nothing", async ({ args }) => {
    const diner = await newDiner(PROFILE);

    await diner.rejected("add_to_cart", args);

    expect((await diner.cart()).items).toEqual([]);
  });
});
