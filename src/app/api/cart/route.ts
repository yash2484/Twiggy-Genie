import { callTool } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";

export function GET(request: Request) {
  return asUser(request, (ctx) => callTool("view_cart", ctx, {}));
}
