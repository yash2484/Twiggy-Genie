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
 * The failed query inside an error, if there is one. Better Auth wraps Drizzle's error in one of its
 * own, so this looks through every layer. It goes by the fields because a build can hold two copies
 * of Drizzle, and `instanceof` knows only one.
 */
export function failedQuery(error: unknown): { cause: unknown; params: unknown[] } | null {
  for (let layer = error; layer instanceof Error; layer = layer.cause) {
    if (!("query" in layer && "params" in layer)) continue;
    const params = Array.isArray(layer.params) ? layer.params : [];
    return { cause: layer.cause, params: params.flat(Number.POSITIVE_INFINITY) };
  }
  return null;
}

/**
 * The same failure with nothing in it that a user gave us or that identifies them. A failed query
 * holds its parameters, which include emails, password hashes and session tokens.
 */
function withoutValues(error: Error): Error {
  const { cause, params } = failedQuery(error) ?? { cause: error, params: [] };
  if (!(cause instanceof Error)) return new Error("A database query failed.");
  const { message, stack = "" } = cause;
  const code = "code" in cause ? String(cause.code) : "";
  const safe = new Error(message);
  safe.stack = stack;
  if (repeatsAValue(message, code, params)) {
    safe.message = `Database error ${code}. Its message repeats a value, so it is left out.`;
    const messageAt = stack.indexOf(message);
    const frames = messageAt === -1 ? "" : stack.slice(messageAt + message.length);
    safe.stack = `Error: ${safe.message}${frames}`;
  }
  return safe;
}

/**
 * Postgres names tables and constraints in its messages, which help, but it can also quote a value:
 * `invalid input syntax for type uuid: "…"`. Class 22 is for values it could not take.
 */
function repeatsAValue(message: string, code: string, params: unknown[]): boolean {
  return (
    code.startsWith("22") ||
    params.some((value) => typeof value === "string" && value.length > 3 && message.includes(value))
  );
}

const SECRETS = ["GENIE_API_KEY", "GENIE_FALLBACK_API_KEY", "BETTER_AUTH_SECRET", "DATABASE_URL"];

/** A model provider can repeat the key it was sent, for example to say that it is wrong. */
function withoutSecrets(text: string): string {
  return SECRETS.reduce((rest, name) => {
    const secret = process.env[name] ?? "";
    return secret.length < 8 ? rest : rest.replaceAll(secret, `[${name}]`);
  }, text);
}

export function logUnexpected(where: string, error: unknown): void {
  const text = error instanceof Error ? withoutValues(error).stack : undefined;
  console.error(`Unexpected error in ${where}`, withoutSecrets(text ?? typeof error));
}

/** For reads made by a page: Next.js logs everything about whatever a page throws. */
export async function withoutQueryValues<T>(read: Promise<T>): Promise<T> {
  try {
    return await read;
  } catch (error) {
    throw error instanceof Error ? withoutValues(error) : new Error("A read failed.");
  }
}
