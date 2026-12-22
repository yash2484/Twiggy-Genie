import { z } from "zod";
import { getDb } from "@/server/db/client";
import { errorResponse } from "@/server/http/responses";
import { requireBrowserSession } from "@/server/http/session";
import { revokeToken } from "@/server/identity/tokens";

export async function DELETE(request: Request, { params }: RouteContext<"/api/tokens/[id]">) {
  try {
    const userId = await requireBrowserSession(request);
    const tokenId = z.uuid().parse((await params).id);
    const revoked = await revokeToken(getDb(), { userId, tokenId });
    return new Response(null, { status: revoked ? 204 : 404 });
  } catch (error) {
    return errorResponse(error);
  }
}
