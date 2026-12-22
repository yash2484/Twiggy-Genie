import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { plainText } from "@/contract/text";
import { accessTokens, users } from "@/server/db/schema";
import { HttpError } from "@/server/errors";
import { asUser } from "@/server/http/as-user";
import { authenticateBrowser } from "@/server/http/authenticate";
import { readJson } from "@/server/http/responses";
import { issueToken } from "@/server/identity/tokens";

const MAX_ACTIVE_TOKENS = 10;

const activeTokensOf = (userId: string) =>
  and(
    eq(accessTokens.userId, userId),
    eq(accessTokens.purpose, "personal"),
    isNull(accessTokens.revokedAt),
    gt(accessTokens.expiresAt, new Date()),
  );

/** Active personal tokens. Only metadata: the token itself cannot be read back. */
export function GET(request: Request) {
  return asUser(
    request,
    async ({ db, userId }) => ({
      tokens: await db
        .select({
          id: accessTokens.id,
          label: accessTokens.label,
          created_at: accessTokens.createdAt,
          expires_at: accessTokens.expiresAt,
        })
        .from(accessTokens)
        .where(activeTokensOf(userId))
        .orderBy(desc(accessTokens.createdAt)),
    }),
    authenticateBrowser,
  );
}

const createSchema = z.object({ label: plainText(40).trim().min(1) });

/** Shows the new token once. A bearer token cannot mint another, so a leak cannot renew itself. */
export function POST(request: Request) {
  return asUser(
    request,
    async ({ db, userId }) => {
      const { label } = createSchema.parse(await readJson(request));
      const { id, token, expiresAt } = await db.transaction(async (tx) => {
        // One at a time for each user, so requests sent together cannot all see the last free place.
        await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
        if ((await tx.$count(accessTokens, activeTokensOf(userId))) >= MAX_ACTIVE_TOKENS) {
          throw new HttpError(
            409,
            "TOKEN_LIMIT",
            "You already have ten active tokens. Revoke one first.",
          );
        }
        return issueToken(tx, { userId, purpose: "personal", label });
      });
      return Response.json(
        { id, token, expires_at: expiresAt },
        { status: 201, headers: { "cache-control": "no-store" } },
      );
    },
    authenticateBrowser,
  );
}
