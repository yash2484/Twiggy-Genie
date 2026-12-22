import { z } from "zod";
import { asUser } from "@/server/http/as-user";
import { readJson } from "@/server/http/responses";
import {
  profileInputSchema,
  requireProfile,
  saveProfile,
  toProfileView,
} from "@/server/identity/profiles";

export function GET(request: Request) {
  return asUser(request, async ({ db, userId }) => toProfileView(await requireProfile(db, userId)));
}

/** Replaces the whole profile. Any open preview stops being valid. */
const basedOnSchema = z.object({ version: z.int().optional() });

export function PUT(request: Request) {
  return asUser(request, async ({ db, userId }) => {
    const body = await readJson(request);
    const values = profileInputSchema.parse(body);
    const { version } = basedOnSchema.parse(body);
    return toProfileView(await saveProfile(db, userId, values, version));
  });
}
