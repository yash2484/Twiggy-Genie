import { DrizzleQueryError } from "drizzle-orm";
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

export function logUnexpected(where: string, error: unknown): void {
  // Drizzle's own message repeats the query parameters. The driver's error under it does not.
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  console.error(
    `Unexpected error in ${where}`,
    cause instanceof Error ? cause.stack : typeof cause,
  );
}
