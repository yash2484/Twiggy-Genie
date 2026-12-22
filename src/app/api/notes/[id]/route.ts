import { z } from "zod";
import { forgetNote } from "@/server/agent/memory";
import { getDb } from "@/server/db/client";
import { errorResponse } from "@/server/http/responses";
import { requireBrowserSession } from "@/server/http/session";

export async function DELETE(request: Request, { params }: RouteContext<"/api/notes/[id]">) {
  try {
    const userId = await requireBrowserSession(request);
    const noteId = z.uuid().parse((await params).id);
    const forgotten = await forgetNote(getDb(), userId, noteId);
    return new Response(null, { status: forgotten ? 204 : 404 });
  } catch (error) {
    return errorResponse(error);
  }
}
