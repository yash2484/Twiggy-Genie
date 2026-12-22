import type { CommerceContext } from "../commerce";
import { getDb } from "../db/client";
import { authenticate } from "./authenticate";
import { errorResponse } from "./responses";

/** Everything a REST route shares: who is calling, the error shape and no caching. */
export async function asUser(
  request: Request,
  run: (ctx: CommerceContext) => Promise<unknown>,
  identify: (request: Request) => Promise<string> = authenticate,
): Promise<Response> {
  try {
    const userId = await identify(request);
    const result = await run({ db: getDb(), userId, now: () => new Date() });
    if (result instanceof Response) return result;
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
