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
export function PUT(request: Request) {
  return asUser(request, async ({ db, userId }) => {
    const values = profileInputSchema.parse(await readJson(request));
    return toProfileView(await saveProfile(db, userId, values));
  });
}
