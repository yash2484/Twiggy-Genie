import { env } from "../env";
import { sessionUserId } from "../identity/auth";

export class UnauthenticatedError extends Error {
  constructor(message = "Sign in to do that.") {
    super(message);
    this.name = "UnauthenticatedError";
  }
}

export class CrossOriginError extends Error {
  constructor() {
    super("This request came from another site.");
    this.name = "CrossOriginError";
  }
}

const READ_METHODS = new Set(["GET", "HEAD"]);

/**
 * The signed-in browser user. Cookies travel with requests other sites trigger, so anything that
 * writes must also come from our own origin.
 */
export async function requireBrowserSession(request: Request): Promise<string> {
  if (!READ_METHODS.has(request.method)) {
    const origin = request.headers.get("origin");
    if (origin !== new URL(env().APP_URL).origin) throw new CrossOriginError();
  }
  const userId = await sessionUserId(request.headers);
  if (!userId) throw new UnauthenticatedError();
  return userId;
}
