import { describe, expect, test } from "vitest";
import { CITY_NAMES } from "./oracle/dataset";
import { newDiner } from "./support/diner";
import { postEvalToken } from "./support/http";

const PROFILE = { diet: "veg", allergens: ["peanut"], city: "Bengaluru" };

describe("POST /api/eval/token", () => {
  test("answers with exactly {token: string} and no other key", async () => {
    const response = await postEvalToken(JSON.stringify(PROFILE));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["token"]);
    expect(body.token).toEqual(expect.stringMatching(/\S/));
  });

  test("creates a new user on every call, with a cart of its own", async () => {
    const first = await newDiner(PROFILE);
    await first.add("D0001");
    const second = await newDiner(PROFILE);

    expect(second.token).not.toBe(first.token);
    expect((await second.cart()).items).toEqual([]);
    expect((await first.cart()).items).toHaveLength(1);
  });

  test.for(["veg", "eggetarian", "jain", "nonveg"] as const)(
    "accepts a %s profile and applies it",
    async (diet) => {
      const diner = await newDiner({ diet, allergens: [], city: "Bengaluru" });

      const result = await diner.call("search_restaurants", {});

      expect(result.applied).toEqual({ diet, allergens: [] });
    },
  );

  test.for(CITY_NAMES)("accepts a profile in %s and searches that city", async (city) => {
    const diner = await newDiner({ diet: "nonveg", allergens: [], city });

    expect((await diner.call("search_restaurants", {})).city).toBe(city);
  });

  test("works without a budget, and then sets no limit", async () => {
    const diner = await newDiner(PROFILE);

    expect((await diner.cart()).budget).toMatchObject({ limit: null, source: null });
  });

  test("keeps a budget when one is sent", async () => {
    const diner = await newDiner({ ...PROFILE, budget: 400 });

    expect((await diner.cart()).budget).toMatchObject({ limit: 400, source: "profile" });
  });

  test.for([
    { what: "a body that is not JSON", body: "diet=veg" },
    { what: "an empty body", body: "" },
    { what: "a JSON array", body: "[]" },
    { what: "a JSON string", body: '"veg"' },
    { what: "an empty object", body: "{}" },
    { what: "an unknown diet", body: JSON.stringify({ ...PROFILE, diet: "carnivore" }) },
    { what: "a city we do not serve", body: JSON.stringify({ ...PROFILE, city: "Atlantis" }) },
    { what: "a budget in words", body: JSON.stringify({ ...PROFILE, budget: "lots" }) },
    { what: "a negative budget", body: JSON.stringify({ ...PROFILE, budget: -5 }) },
    { what: "allergens not in a list", body: JSON.stringify({ ...PROFILE, allergens: "peanut" }) },
  ])("answers 400 to $what and issues no token", async ({ body }) => {
    const response = await postEvalToken(body);

    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain('"token"');
  });
});
