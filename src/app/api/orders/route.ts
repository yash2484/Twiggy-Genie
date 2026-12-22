import { callTool, listOrders } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";
import { readJson } from "@/server/http/responses";

/** The caller's latest orders, newest first. */
export function GET(request: Request) {
  return asUser(request, async (ctx) => ({ orders: await listOrders(ctx) }));
}

/** Places a previewed order. The body is the `place_order` input. */
export function POST(request: Request) {
  return asUser(request, async (ctx) => callTool("place_order", ctx, await readJson(request)));
}
