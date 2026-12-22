import { z } from "zod";
import { CommerceError, type ErrorCode, type ErrorDetails } from "@/contract/errors";

export interface ErrorBody {
  code: ErrorCode | "INTERNAL";
  message: string;
  details: ErrorDetails;
}

/** A refusal that belongs to HTTP and not to commerce, such as a missing session. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** What a caller may learn about a failure. MCP and REST both send this. */
export function toErrorBody(error: unknown, where: string): ErrorBody {
  if (error instanceof CommerceError) return error.toJSON();
  if (error instanceof z.ZodError) {
    return { code: "INVALID_INPUT", message: z.prettifyError(error), details: {} };
  }
  logUnexpected(where, error);
  return { code: "INTERNAL", message: "Something went wrong on our side.", details: {} };
}

/**
 * Drizzle's own error repeats the query parameters. The driver's error under it does not. Better
 * Auth wraps Drizzle's in one of its own, so this looks through every layer. It goes by the fields
 * because a build can hold two copies of Drizzle, and `instanceof` knows only one of them.
 */
function driverError(error: unknown): unknown {
  for (let layer = error; layer instanceof Error; layer = layer.cause) {
    if ("query" in layer && "params" in layer) {
      return layer.cause ?? new Error("A database query failed.");
    }
  }
  return error;
}

export function logUnexpected(where: string, error: unknown): void {
  const cause = driverError(error);
  console.error(
    `Unexpected error in ${where}`,
    cause instanceof Error ? cause.stack : typeof cause,
  );
}

/**
 * For reads made by a page: Next.js logs everything about whatever a page throws. The driver's
 * error can quote the row it refused, so only its message and stack go on.
 */
export async function withoutQueryValues<T>(read: Promise<T>): Promise<T> {
  try {
    return await read;
  } catch (error) {
    const cause = driverError(error);
    const safe = new Error(cause instanceof Error ? cause.message : "A read failed.");
    if (cause instanceof Error) safe.stack = cause.stack;
    throw safe;
  }
}
