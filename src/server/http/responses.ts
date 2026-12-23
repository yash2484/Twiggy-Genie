import { CommerceError } from "@/contract/errors";
import { type ErrorBody, HttpError, toErrorBody } from "../errors";

const STATUS: Partial<Record<ErrorBody["code"], number>> = {
  INVALID_INPUT: 400,
  RESTAURANT_NOT_FOUND: 404,
  DISH_NOT_FOUND: 404,
  DISH_NOT_IN_CART: 404,
  ORDER_NOT_FOUND: 404,
  CONFIRMATION_NOT_FOUND: 404,
  GROUP_NOT_FOUND: 404,
  FRIEND_NOT_FOUND: 404,
  INTERNAL: 500,
};

/** One error shape for the whole REST API: `{ error: { code, message, details } }`. */
export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    const { status, code, message } = error;
    return Response.json(
      { error: { code, message, details: {} } },
      { status, headers: status === 401 ? { "www-authenticate": "Bearer" } : undefined },
    );
  }
  const body = toErrorBody(error, "the REST API");
  // 409: the request was understood, but the current state or the user's profile refuses it.
  return Response.json({ error: body }, { status: STATUS[body.code] ?? 409 });
}

/** The largest honest request is a 1,000 character message or a profile, so this is generous. */
const MAX_BODY_BYTES = 64 * 1024;

/** Stops reading at the limit, because a length header can be missing or untrue. */
export async function readBody(request: Request): Promise<string> {
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part?.value; part = await reader?.read()) {
    bytes += part.value.byteLength;
    if (bytes > MAX_BODY_BYTES) {
      await reader?.cancel();
      throw new HttpError(413, "BODY_TOO_LARGE", "The request body is too large.");
    }
    text += decoder.decode(part.value, { stream: true });
  }
  return text + decoder.decode();
}

/** The same request with its body read, for a library that would read without a limit. */
export async function withReadBody(request: Request): Promise<Request> {
  const { url, method, headers, signal } = request;
  return new Request(url, { method, headers, signal, body: await readBody(request) });
}

export async function readJson(request: Request): Promise<unknown> {
  const body = await readBody(request);
  try {
    return JSON.parse(body);
  } catch {
    throw new CommerceError("INVALID_INPUT", "The request body must be valid JSON.");
  }
}
