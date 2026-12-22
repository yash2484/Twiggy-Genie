import type { z } from "zod";
import type { Db } from "@/server/db/client";
import { createEvalUser } from "@/server/identity/eval-user";
import { profileInputSchema } from "@/server/identity/profiles";

/** A fresh user with a permissive Bengaluru profile unless the test narrows it. */
export function newUser(db: Db, profile: Partial<z.input<typeof profileInputSchema>> = {}) {
  return createEvalUser(
    db,
    profileInputSchema.parse({ diet: "nonveg", city: "Bengaluru", ...profile }),
  );
}
