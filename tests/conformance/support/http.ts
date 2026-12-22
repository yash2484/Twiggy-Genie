import { inject } from "vitest";

/** The body of `POST /api/eval/token`. Loose strings, so tests can send spellings and nonsense. */
export interface ProfileBody {
  diet: string;
  city: string;
  allergens?: string[];
  budget?: number;
  address?: string;
}

export function endpoint(path: string): URL {
  return new URL(`${inject("baseUrl")}${path}`);
}

export function postEvalToken(body: string): Promise<Response> {
  return fetch(endpoint("/api/eval/token"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

export async function mintToken(profile: ProfileBody): Promise<string> {
  const response = await postEvalToken(JSON.stringify(profile));
  const text = await response.text();
  if (response.status !== 200) {
    throw new Error(`POST /api/eval/token answered ${response.status}: ${text.slice(0, 500)}`);
  }
  const { token } = JSON.parse(text) as { token?: unknown };
  if (typeof token !== "string" || !token) {
    throw new Error(`POST /api/eval/token returned no token: ${text.slice(0, 500)}`);
  }
  return token;
}

/** A JSON-RPC request to /mcp with exactly the Authorization header given, or none. */
export function postMcp(authorization: string | undefined, message: object): Promise<Response> {
  return fetch(endpoint("/mcp"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(authorization === undefined ? {} : { authorization }),
    },
    body: JSON.stringify(message),
  });
}
