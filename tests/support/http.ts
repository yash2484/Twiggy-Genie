import { testDatabaseUrl } from "./db";

export const ORIGIN = "http://localhost:3110";

/** Route handlers read the environment on first use, so this has to run before any request. */
export function setTestEnvironment() {
  Object.assign(process.env, {
    DATABASE_URL: testDatabaseUrl(),
    APP_URL: ORIGIN,
    BETTER_AUTH_SECRET: "a-secret-that-only-the-tests-use-0123456789",
  });
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
