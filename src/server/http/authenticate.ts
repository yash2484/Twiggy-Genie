import { getDb } from "../db/client";
import { env } from "../env";
import { HttpError } from "../errors";
import { sessionUserId } from "../identity/auth";
import { verifyToken } from "../identity/tokens";

const SAFE_METHODS = new Set(["GET", "HEAD"]);

/** Accepts a bearer token or the web app's session cookie, and resolves to the user id. */
export async function authenticate(request: Request): Promise<string> {
  const authorization = request.headers.get("authorization");
  if (authorization === null) return authenticateBrowser(request);
  // A bad token is an error, even when a valid cookie came along with it.
  const token = /^Bearer (\S+)$/i.exec(authorization)?.[1];
  const verified = token ? await verifyToken(getDb(), token) : null;
  if (!verified) throw unauthorized();
  return verified.userId;
}

/** Only the signed-in web app. Used where a leaked bearer token must not be enough. */
export async function authenticateBrowser(request: Request): Promise<string> {
  const userId = await sessionUserId(request.headers);
  if (!userId) throw unauthorized();
  // Browsers attach cookies to requests other sites start. The Origin header tells those apart.
  if (!SAFE_METHODS.has(request.method) && !isSameOrigin(request)) {
    throw new HttpError(
      403,
      "FORBIDDEN_ORIGIN",
      "This request did not come from the Twiggy Genie site.",
    );
  }
  return userId;
}

function isSameOrigin(request: Request): boolean {
  return request.headers.get("origin") === new URL(env().APP_URL).origin;
}

const unauthorized = () =>
  new HttpError(401, "UNAUTHORIZED", "Sign in, or send a valid bearer token.");
