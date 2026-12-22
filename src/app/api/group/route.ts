import { closeGroup, openGroup, viewGroup } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";

/** The caller's open group and who joined it, or null. */
export function GET(request: Request) {
  return asUser(request, viewGroup);
}

/** Opens a group for the caller's cart. Asking again returns the open one. */
export function POST(request: Request) {
  return asUser(request, openGroup);
}

/** Ends the link and takes friends' dishes off the cart. */
export function DELETE(request: Request) {
  return asUser(request, async (ctx) => {
    await closeGroup(ctx);
    return new Response(null, { status: 204 });
  });
}
