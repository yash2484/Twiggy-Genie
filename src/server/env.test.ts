import { beforeEach, expect, it, vi } from "vitest";

/** The app reads its environment once, so each test needs a fresh copy of the module. */
async function read(values: Record<string, string>) {
  vi.unstubAllEnvs();
  vi.stubEnv("DATABASE_URL", "postgres://localhost/any");
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  return (await import("./env")).env();
}
beforeEach(() => vi.resetModules());

it("reads an empty line in an env file as not set", async () => {
  const env = await read({
    APP_URL: "",
    GENIE_API_KEY: "",
    GENIE_DAILY_USER_LIMIT: "",
    GENIE_DAILY_TOTAL_LIMIT: "",
  });
  expect(env).toMatchObject({
    APP_URL: "http://localhost:3000",
    GENIE_DAILY_USER_LIMIT: 80,
    GENIE_DAILY_TOTAL_LIMIT: 2000,
  });
  expect(env.GENIE_API_KEY).toBeUndefined();
});

it("takes its address from Vercel unless APP_URL says otherwise", async () => {
  const VERCEL_PROJECT_PRODUCTION_URL = "genie.example";
  expect((await read({ APP_URL: "", VERCEL_PROJECT_PRODUCTION_URL })).APP_URL).toBe(
    "https://genie.example",
  );
  vi.resetModules();
  const own = "https://food.example";
  expect((await read({ APP_URL: own, VERCEL_PROJECT_PRODUCTION_URL })).APP_URL).toBe(own);
});
