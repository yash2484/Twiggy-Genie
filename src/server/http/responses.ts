import { z } from "zod";
import { CommerceError, type ErrorCode } from "@/contract/errors";
import { ConversationError } from "../agent/store";
import { CrossOriginError, UnauthenticatedError } from "./session";

const STATUS: Partial<Record<ErrorCode, number>> = {
  INVALID_INPUT: 400,
  RESTAURANT_NOT_FOUND: 404,
  DISH_NOT_FOUND: 404,
  DISH_NOT_IN_CART: 404,
  ORDER_NOT_FOUND: 404,
  CONFIRMATION_NOT_FOUND: 404,
};

/** One error shape for the whole REST API: `{ error: { code, message, details } }`. */
export function errorResponse(error: unknown): Response {
  if (error instanceof z.ZodError) {
    return errorResponse(new CommerceError("INVALID_INPUT", z.prettifyError(error)));
  }
  if (error instanceof CommerceError) {
    // 409: the request was understood, but the current state or the user's profile refuses it.
    return Response.json({ error: error.toJSON() }, { status: STATUS[error.code] ?? 409 });
  }
  if (error instanceof ConversationError) {
    return plainError(error.code === "DUPLICATE_MESSAGE" ? 409 : 404, error.code, error);
  }
  if (error instanceof UnauthenticatedError) return plainError(401, "UNAUTHENTICATED", error);
  if (error instanceof CrossOriginError) return plainError(403, "CROSS_ORIGIN", error);
  console.error("Unhandled API error", error);
  return Response.json(
    { error: { code: "INTERNAL", message: "Something went wrong on our side.", details: {} } },
    { status: 500 },
  );
}

function plainError(status: number, code: string, error: Error): Response {
  return Response.json({ error: { code, message: error.message, details: {} } }, { status });
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new CommerceError("INVALID_INPUT", "The request body must be valid JSON.");
  }
}
