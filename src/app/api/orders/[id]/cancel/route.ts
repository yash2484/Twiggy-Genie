import { callTool } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";

export function POST(request: Request, { params }: RouteContext<"/api/orders/[id]/cancel">) {
  return asUser(request, async (ctx) =>
    callTool("cancel_order", ctx, { order_id: (await params).id }),
  );
}
