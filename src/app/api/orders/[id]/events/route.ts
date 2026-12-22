import { callTool } from "@/server/commerce";
import { asUser } from "@/server/http/as-user";
import { orderEvents } from "@/server/http/order-events";

/** Serverless functions have to end. The browser reconnects by itself when this one does. */
export const maxDuration = 300;
const STREAM_MS = 280_000;

/** Server-sent events: the order now, then again each time its status changes. */
export function GET(request: Request, { params }: RouteContext<"/api/orders/[id]/events">) {
  return asUser(request, async (ctx) => {
    const { id } = await params;
    const read = () => callTool("track_order", ctx, { order_id: id });
    // Read once before streaming, so an unknown order is a normal 404.
    const first = await read();
    return new Response(orderEvents(first, read, request.signal, { lifetimeMs: STREAM_MS }), {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store, no-transform",
        "x-accel-buffering": "no",
      },
    });
  });
}
