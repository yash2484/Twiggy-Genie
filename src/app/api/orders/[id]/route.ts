import { callTool } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";

export function GET(request: Request, { params }: RouteContext<"/api/orders/[id]">) {
  return asUser(request, async (ctx) =>
    callTool("track_order", ctx, { order_id: (await params).id }),
  );
}
