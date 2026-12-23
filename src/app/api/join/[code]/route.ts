import { joinInputSchema } from "@/contract/group";
import { joinGroup, viewJoinedGroup } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";
import { readJson } from "@/server/http/responses";

/** What a friend with the link sees. */
export function GET(request: Request, { params }: RouteContext<"/api/join/[code]">) {
  return asUser(request, async (ctx) => viewJoinedGroup(ctx, (await params).code));
}

/** Joins under a name, or changes the name. */
export function POST(request: Request, { params }: RouteContext<"/api/join/[code]">) {
  return asUser(request, async (ctx) => {
    const input = joinInputSchema.parse(await readJson(request));
    return joinGroup(ctx, (await params).code, input);
  });
}
