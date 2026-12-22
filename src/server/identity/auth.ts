import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "../db/client";
import * as schema from "../db/schema";
import { env } from "../env";

function createAuth() {
  const { APP_URL, BETTER_AUTH_SECRET } = env();
  if (!BETTER_AUTH_SECRET) throw new Error("BETTER_AUTH_SECRET is required to sign sessions.");
  return betterAuth({
    baseURL: APP_URL,
    secret: BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), { provider: "pg", schema, usePlural: true }),
    emailAndPassword: { enabled: true, minPasswordLength: 8, autoSignIn: true },
    // Must stay last: it copies Set-Cookie headers into Next's cookie store.
    plugins: [nextCookies()],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

/** Built on first use, so building the app does not need a database or a secret. */
export function getAuth() {
  instance ??= createAuth();
  return instance;
}

export async function sessionUserId(headers: Headers): Promise<string | null> {
  const session = await getAuth().api.getSession({ headers });
  return session?.user.id ?? null;
}
