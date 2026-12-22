import { callTool } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";
import { readJson } from "@/server/http/responses";

/** Adds, sets, removes and swaps. The body is the `add_to_cart` input. */
export function POST(request: Request) {
  return asUser(request, async (ctx) => callTool("add_to_cart", ctx, await readJson(request)));
}
