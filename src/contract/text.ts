import { z } from "zod";

/** Text from outside. Postgres cannot store a NUL character, so it is refused here by name. */
export function plainText(maxLength: number) {
  return z
    .string()
    .max(maxLength)
    .refine((text) => !text.includes("\u0000"), "Remove the NUL character.");
}

export const MAX_NAME_LENGTH = 60;
export const displayName = plainText(MAX_NAME_LENGTH).trim().min(1, "Enter a name.");
