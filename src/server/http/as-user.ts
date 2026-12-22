import type { CommerceContext } from "../commerce";
import { getDb } from "../db/client";
import { authenticate } from "./authenticate";
import { errorResponse } from "./responses";

/** Everything a REST route shares: who is calling, the error shape and no caching. */
export async function asUser(
  request: Request,
  run: (ctx: CommerceContext) => Promise<unknown>,
): Promise<Response> {
  try {
    const user = await authenticate(request);
    if (user instanceof Response) return user;
    const result = await run({ db: getDb(), userId: user, now: () => new Date() });
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
