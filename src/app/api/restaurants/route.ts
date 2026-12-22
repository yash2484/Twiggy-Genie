import { callTool } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";
import { searchInput } from "@/server/http/search-params";

export function GET(request: Request) {
  const input = searchInput(new URL(request.url).searchParams);
  return asUser(request, (ctx) => callTool("search_restaurants", ctx, input));
}
