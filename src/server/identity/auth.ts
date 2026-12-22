import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";
import { displayName } from "@/contract/text";
import { getDb } from "../db/client";
import * as schema from "../db/schema";
import { env } from "../env";
import { logUnexpected, withoutQueryValues } from "../errors";
import { adoptGuest } from "./guests";

async function checkName(user: { name?: string }) {
  const checked = displayName.optional().safeParse(user.name);
  if (checked.success) return;
  throw new APIError("BAD_REQUEST", { message: checked.error.issues[0]?.message });
}

function createAuth() {
  const { APP_URL, BETTER_AUTH_SECRET } = env();
  if (!BETTER_AUTH_SECRET) throw new Error("BETTER_AUTH_SECRET is required to sign sessions.");
  return betterAuth({
    baseURL: APP_URL,
    secret: BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), { provider: "pg", schema, usePlural: true }),
    // Friends who open a group link share one Wi-Fi. The default lets in three every ten seconds.
    rateLimit: { customRules: { "/sign-in/anonymous": { window: 10, max: 20 } } },
    emailAndPassword: { enabled: true, minPasswordLength: 8, autoSignIn: true },
    databaseHooks: {
      user: { create: { before: checkName }, update: { before: checkName } },
    },
    // Left to itself, Better Auth prints whole errors, and a failed query holds session tokens,
    // emails and password hashes. The route catches what it throws and logs it without them.
    onAPIError: { throw: true },
    logger: {
      log: (level, ...logged: unknown[]) => {
        if (level !== "error") return;
        // Some failures reach only this logger. A sign-up that cannot be saved is one.
        const error = logged.find((item) => item instanceof Error);
        if (error) logUnexpected("accounts", error);
        else console.error(`Auth: ${String(logged[0]).split("\n")[0]?.slice(0, 200)}`);
      },
    },
    plugins: [
      anonymous({
        generateName: () => "Guest",
        onLinkAccount: ({ anonymousUser, newUser }) =>
          adoptGuest(getDb(), { guestId: anonymousUser.user.id, userId: newUser.user.id }),
      }),
      // Must stay last: it copies Set-Cookie headers into Next's cookie store.
      nextCookies(),
    ],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

/** Built on first use, so building the app does not need a database or a secret. */
export function getAuth() {
  instance ??= createAuth();
  return instance;
}

/** Guests have no name. The one on their account was made up by the sign-in. */
export async function sessionUser(
  headers: Headers,
): Promise<{ id: string; name: string | null } | null> {
  const session = await withoutQueryValues(getAuth().api.getSession({ headers }));
  if (!session) return null;
  const { id, name, isAnonymous } = session.user;
  return { id, name: isAnonymous ? null : name };
}

export async function sessionUserId(headers: Headers): Promise<string | null> {
  return (await sessionUser(headers))?.id ?? null;
}
