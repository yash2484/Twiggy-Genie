import { z } from "zod";
import { forgetNote } from "@/server/agent/memory";
import { asUser } from "@/server/http/as-user";

export function DELETE(request: Request, { params }: RouteContext<"/api/notes/[id]">) {
  return asUser(request, async ({ db, userId }) => {
    const forgotten = await forgetNote(db, userId, z.uuid().parse((await params).id));
    return new Response(null, { status: forgotten ? 204 : 404 });
  });
}
