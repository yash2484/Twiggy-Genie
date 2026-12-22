import { listNotes } from "@/server/agent/memory";
import { getDb } from "@/server/db/client";
import { errorResponse } from "@/server/http/responses";
import { requireBrowserSession } from "@/server/http/session";

export async function GET(request: Request) {
  try {
    const userId = await requireBrowserSession(request);
    return Response.json({ notes: await listNotes(getDb(), userId) });
  } catch (error) {
    return errorResponse(error);
  }
}
