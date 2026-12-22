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

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new CommerceError("INVALID_INPUT", "The request body must be valid JSON.");
  }
}
