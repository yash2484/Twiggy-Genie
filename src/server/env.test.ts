import { afterEach, expect, it, vi } from "vitest";
import { env } from "./env";

afterEach(() => vi.unstubAllEnvs());

it("reads an empty line in an env file as not set", () => {
  vi.stubEnv("DATABASE_URL", "postgres://localhost/any");
  vi.stubEnv("GENIE_API_KEY", "");
  vi.stubEnv("GENIE_DAILY_USER_LIMIT", "");
  vi.stubEnv("GENIE_DAILY_TOTAL_LIMIT", "");
  expect(env()).toMatchObject({ GENIE_DAILY_USER_LIMIT: 80, GENIE_DAILY_TOTAL_LIMIT: 2000 });
  expect(env().GENIE_API_KEY).toBeUndefined();
});
