import {
  type AuthInfo,
  createMcpHandler,
  OAuthError,
  OAuthErrorCode,
  requireBearerAuth,
} from "@modelcontextprotocol/server";
import { getDb } from "../db/client";
import { HttpError, logUnexpected } from "../errors";
import { errorResponse, readBody } from "../http/responses";
import { verifyToken } from "../identity/tokens";
import { createMcpServer } from "./server";

const authenticate = requireBearerAuth({ verifier: { verifyAccessToken } });

async function verifyAccessToken(token: string): Promise<AuthInfo> {
  const verified = await verifyToken(getDb(), token).catch((error: unknown) => {
    logUnexpected("the MCP token check", error);
    throw error;
  });
  if (!verified) {
    throw new OAuthError(OAuthErrorCode.InvalidToken, "Token is unknown, expired or revoked");
  }
  return {
    token,
    clientId: verified.tokenId,
    scopes: [],
    expiresAt: Math.floor(verified.expiresAt.getTime() / 1000),
    extra: { userId: verified.userId },
  };
}

/** Stateless. The same factory serves current clients and those that still send `initialize`. */
const mcp = createMcpHandler(({ authInfo }) => {
  const userId = authInfo?.extra?.userId;
  if (typeof userId !== "string") throw new Error("An MCP request got past authentication");
  return createMcpServer({ db: getDb(), userId, now: () => new Date() });
});

export async function handleMcp(request: Request): Promise<Response> {
  const auth = await authenticate(request);
  const response = auth instanceof Response ? auth : await answer(request, auth);
  for (const [name, value] of Object.entries(CORS)) response.headers.set(name, value);
  return response;
}

async function answer(request: Request, authInfo: AuthInfo): Promise<Response> {
  if (request.method !== "POST") return mcp.fetch(request, { authInfo });
  try {
    const { url, method, headers, signal } = request;
    const body = await readBody(request);
    return await mcp.fetch(new Request(url, { method, headers, signal, body }), { authInfo });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    throw error;
  }
}

/**
 * Any origin may call `/mcp`, so browser-based MCP tools work. That is safe because it only
 * accepts a bearer token: a hostile page cannot borrow a visitor's cookies here.
 */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version",
};

export function preflightMcp(request: Request): Response {
  const requested = request.headers.get("access-control-request-headers");
  return new Response(null, {
    status: 204,
    headers: {
      ...CORS,
      "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
      // Echoed because "*" does not cover Authorization, and clients add Mcp-Param-* headers.
      "access-control-allow-headers": requested ?? "authorization, content-type",
      "access-control-max-age": "86400",
      vary: "Access-Control-Request-Headers",
    },
  });
}
