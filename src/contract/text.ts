import { z } from "zod";

/** Text from outside. Postgres cannot store a NUL character, so it is refused here by name. */
export function plainText(maxLength: number) {
  return z
    .string()
    .max(maxLength)
    .refine((text) => !text.includes("\u0000"), "Remove the NUL character.");
}
