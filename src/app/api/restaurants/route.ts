import { callTool, searchEveryDish } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";
import { searchInput } from "@/server/http/search-params";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const input = searchInput(params);
  return asUser(request, (ctx) =>
    params.get("dishes") === "all"
      ? searchEveryDish(ctx, input)
      : callTool("search_restaurants", ctx, input),
  );
}
