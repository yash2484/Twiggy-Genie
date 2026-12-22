import { z } from "zod";
import { asUser } from "@/server/http/as-user";
import { authenticateBrowser } from "@/server/http/authenticate";
import { revokeToken } from "@/server/identity/tokens";

export function DELETE(request: Request, { params }: RouteContext<"/api/tokens/[id]">) {
  return asUser(
    request,
    async ({ db, userId }) => {
      const tokenId = z.uuid().parse((await params).id);
      const revoked = await revokeToken(db, { userId, tokenId });
      return new Response(null, { status: revoked ? 204 : 404 });
    },
    authenticateBrowser,
  );
}
