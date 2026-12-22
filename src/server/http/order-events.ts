import { setTimeout as sleep } from "node:timers/promises";
import type { Order } from "@/contract/tools";
import { logUnexpected } from "../errors";

/** The next step is on a known schedule. This is how soon a cancellation from elsewhere shows up. */
const RECHECK_MS = 5_000;
/** Land just after a step is due, not just before. */
const MARGIN_MS = 150;

/**
 * One SSE message per status change. It ends when nothing more can happen to the order, when the
 * browser leaves, or when its time is up.
 */
export function orderEvents(
  first: Order,
  read: () => Promise<Order>,
  signal: AbortSignal,
  { lifetimeMs, recheckMs = RECHECK_MS }: { lifetimeMs: number; recheckMs?: number },
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const endsAt = Date.now() + lifetimeMs;

  async function* messages(): AsyncGenerator<string> {
    yield "retry: 2000\n\n";
    let order = first;
    yield toEvent(order);
    while (order.next_status_in_seconds !== null && Date.now() < endsAt) {
      const due = order.next_status_in_seconds * 1000 + MARGIN_MS;
      await sleep(Math.min(due, recheckMs), undefined, { signal });
      const next = await read();
      // A comment keeps proxies from closing a quiet connection.
      yield next.status === order.status ? ": still here\n\n" : toEvent(next);
      order = next;
    }
  }

  const source = messages();
  return new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await source.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (error) {
        if (!signal.aborted) logUnexpected("an order stream", error);
        controller.close();
      }
    },
    async cancel() {
      await source.return(undefined);
    },
  });
}

const toEvent = (order: Order) => `event: order\ndata: ${JSON.stringify(order)}\n\n`;
