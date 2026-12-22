import { randomUUID } from "node:crypto";
import type { Db } from "../db/client";
import { users } from "../db/schema";
import { type ProfileValues, saveProfile } from "./profiles";
import { issueToken } from "./tokens";

/** Creates a brand-new user with this profile and returns a bearer token for `/mcp`. */
export async function createEvalUser(
  db: Db,
  profile: ProfileValues,
): Promise<{ userId: string; token: string }> {
  return db.transaction(async (tx) => {
    const userId = `eval_${randomUUID()}`;
    await tx.insert(users).values({
      id: userId,
      name: "Eval user",
      // .invalid is reserved (RFC 2606), so this can never be a real mailbox. No password is set,
      // so these users cannot sign in to the web app.
      email: `${userId}@eval.invalid`,
    });
    await saveProfile(tx, userId, profile);
    const { token } = await issueToken(tx, { userId, purpose: "eval" });
    return { userId, token };
  });
}
