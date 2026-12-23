import { pickInputSchema } from "@/contract/group";
import { pickDish } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";
import { readJson } from "@/server/http/responses";

/** Sets how many of a dish the caller wants. 0 removes it. */
export function PUT(request: Request, { params }: RouteContext<"/api/join/[code]/picks">) {
  return asUser(request, async (ctx) => {
    const input = pickInputSchema.parse(await readJson(request));
    return pickDish(ctx, (await params).code, input);
  });
}
