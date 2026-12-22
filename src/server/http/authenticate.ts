import { getDb } from "../db/client";
import { env } from "../env";
import { sessionUserId } from "../identity/auth";
import { verifyToken } from "../identity/tokens";

const SAFE_METHODS = new Set(["GET", "HEAD"]);

/**
 * Accepts a bearer token or the web app's session cookie. Resolves to the user id, or to the
 * response to send instead.
 */
export async function authenticate(request: Request): Promise<string | Response> {
  const authorization = request.headers.get("authorization");
  if (authorization !== null) {
    // A bad token is an error, even when a valid cookie came along with it.
    const token = /^Bearer (\S+)$/i.exec(authorization)?.[1];
    const verified = token ? await verifyToken(getDb(), token) : null;
    return verified?.userId ?? unauthorized();
  }

  const userId = await sessionUserId(request.headers);
  if (!userId) return unauthorized();
  // Browsers attach cookies to requests other sites start. The Origin header tells those apart.
  if (!SAFE_METHODS.has(request.method) && !isSameOrigin(request)) return foreignOrigin();
  return userId;
}

function isSameOrigin(request: Request): boolean {
  return request.headers.get("origin") === new URL(env().APP_URL).origin;
}

function unauthorized(): Response {
  const message = "Sign in, or send a valid bearer token.";
  return Response.json(
    { error: { code: "UNAUTHORIZED", message, details: {} } },
    { status: 401, headers: { "www-authenticate": "Bearer" } },
  );
}

function foreignOrigin(): Response {
  const message = "This request did not come from the Twiggy Genie site.";
  return Response.json(
    { error: { code: "FORBIDDEN_ORIGIN", message, details: {} } },
    { status: 403 },
  );
}
