import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { DbExecutor } from "../db/client";
import { accessTokens } from "../db/schema";

export type TokenPurpose = (typeof accessTokens.$inferSelect)["purpose"];

const TOKEN_PREFIX = "twg_";
const DAY_MS = 24 * 60 * 60 * 1000;

const LIFETIME_MS: Record<TokenPurpose, number> = {
  eval: 30 * DAY_MS,
  personal: 90 * DAY_MS,
  // Genie mints one per chat turn, so it only needs to outlive that turn.
  genie: 15 * 60 * 1000,
};

export interface VerifiedToken {
  tokenId: string;
  userId: string;
  purpose: TokenPurpose;
  expiresAt: Date;
}

/** Tokens carry 256 random bits, so a plain digest is enough: there is nothing to brute force. */
function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Returns the raw token once. Only its digest is stored, so it cannot be shown again. */
export async function issueToken(
  db: DbExecutor,
  input: { userId: string; purpose: TokenPurpose; label?: string; now?: Date },
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const now = input.now ?? new Date();
  const expiresAt = new Date(now.getTime() + LIFETIME_MS[input.purpose]);
  const [row] = await db
    .insert(accessTokens)
    .values({
      userId: input.userId,
      purpose: input.purpose,
      label: input.label ?? null,
      tokenHash: digest(token),
      expiresAt,
      createdAt: now,
    })
    .returning({ id: accessTokens.id });
  if (!row) throw new Error("Token insert returned no row");
  return { id: row.id, token, expiresAt };
}

export async function verifyToken(
  db: DbExecutor,
  token: string,
  now = new Date(),
): Promise<VerifiedToken | null> {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const [row] = await db
    .select({
      tokenId: accessTokens.id,
      userId: accessTokens.userId,
      purpose: accessTokens.purpose,
      expiresAt: accessTokens.expiresAt,
    })
    .from(accessTokens)
    .where(
      and(
        eq(accessTokens.tokenHash, digest(token)),
        isNull(accessTokens.revokedAt),
        gt(accessTokens.expiresAt, now),
      ),
    );
  return row ?? null;
}

/** Scoped to the owner, so one user cannot revoke another's token by guessing its id. */
export async function revokeToken(
  db: DbExecutor,
  input: { userId: string; tokenId: string },
): Promise<boolean> {
  const rows = await db
    .update(accessTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(accessTokens.id, input.tokenId),
        eq(accessTokens.userId, input.userId),
        isNull(accessTokens.revokedAt),
      ),
    )
    .returning({ id: accessTokens.id });
  return rows.length > 0;
}
