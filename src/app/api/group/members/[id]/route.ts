import { z } from "zod";
import { removeFriend } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";

/** Removes one friend from the caller's group, with everything they picked. */
export function DELETE(request: Request, { params }: RouteContext<"/api/group/members/[id]">) {
  return asUser(request, async (ctx) => {
    await removeFriend(ctx, z.uuid().parse((await params).id));
    return new Response(null, { status: 204 });
  });
}
