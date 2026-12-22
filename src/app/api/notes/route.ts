import { listNotes } from "@/server/agent/memory";
import { asUser } from "@/server/http/as-user";

/** What Genie has noted about the caller's taste, newest first. */
export function GET(request: Request) {
  return asUser(request, async ({ db, userId }) => ({ notes: await listNotes(db, userId) }));
}
