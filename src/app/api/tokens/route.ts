import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import { accessTokens } from "@/server/db/schema";
import { errorResponse, readJson } from "@/server/http/responses";
import { requireBrowserSession } from "@/server/http/session";
import { issueToken } from "@/server/identity/tokens";

const MAX_ACTIVE_TOKENS = 10;

/** Active personal tokens. Only metadata: the token itself cannot be read back. */
export async function GET(request: Request) {
  try {
    const userId = await requireBrowserSession(request);
    const tokens = await getDb()
      .select({
        id: accessTokens.id,
        label: accessTokens.label,
        created_at: accessTokens.createdAt,
        expires_at: accessTokens.expiresAt,
      })
      .from(accessTokens)
      .where(
        and(
          eq(accessTokens.userId, userId),
          eq(accessTokens.purpose, "personal"),
          isNull(accessTokens.revokedAt),
          gt(accessTokens.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(accessTokens.createdAt));
    return Response.json({ tokens });
  } catch (error) {
    return errorResponse(error);
  }
}

const createSchema = z.object({ label: z.string().trim().min(1).max(40) });

/** Shows the new token once. A bearer token cannot mint another, so a leak cannot renew itself. */
export async function POST(request: Request) {
  try {
    const userId = await requireBrowserSession(request);
    const { label } = createSchema.parse(await readJson(request));
    const db = getDb();
    const active = await db.$count(
      accessTokens,
      and(
        eq(accessTokens.userId, userId),
        eq(accessTokens.purpose, "personal"),
        isNull(accessTokens.revokedAt),
        gt(accessTokens.expiresAt, new Date()),
      ),
    );
    if (active >= MAX_ACTIVE_TOKENS) {
      return Response.json(
        {
          error: {
            code: "TOKEN_LIMIT",
            message: "You already have ten active tokens. Revoke one first.",
            details: { limit: MAX_ACTIVE_TOKENS },
          },
        },
        { status: 409 },
      );
    }
    const { id, token, expiresAt } = await issueToken(db, { userId, purpose: "personal", label });
    return Response.json(
      { id, token, expires_at: expiresAt },
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
