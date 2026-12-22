import { callTool } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";

export function GET(request: Request, { params }: RouteContext<"/api/restaurants/[id]/menu">) {
  return asUser(request, async (ctx) =>
    callTool("get_menu", ctx, { restaurant_id: (await params).id }),
  );
}
