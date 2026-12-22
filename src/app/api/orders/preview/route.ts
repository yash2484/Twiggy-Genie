import { callTool } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";

export function POST(request: Request) {
  return asUser(request, (ctx) => callTool("preview_order", ctx, {}));
}
