import { z } from "zod";
import { getDb } from "@/server/db/client";
import { errorResponse, readJson } from "@/server/http/responses";
import { createEvalUser } from "@/server/identity/eval-user";
import { profileInputSchema } from "@/server/identity/profiles";

/** Orders need a city. The contract always sends one, so this only covers a trimmed request. */
const DEFAULT_CITY = "Bengaluru";

const evalProfileSchema = z.preprocess(
  (body) => (body && typeof body === "object" ? { city: DEFAULT_CITY, ...body } : body),
  profileInputSchema,
);

/**
 * Contract endpoint for automated tests: creates a fresh user with the given profile and returns
 * `{"token": "..."}`. Public by design, so it can only ever create new, empty users.
 */
export async function POST(request: Request) {
  try {
    const profile = evalProfileSchema.parse(await readJson(request));
    const { token } = await createEvalUser(getDb(), profile);
    return Response.json({ token }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
