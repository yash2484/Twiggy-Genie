import type { GenieMessage } from "@/contract/chat";
import type { Order, OrderStatus } from "@/contract/tools";

/** One step of an order, as the chat shows it. */
export interface OrderLine {
  key: string;
  orderId: string;
  /** The id of the message it comes after. */
  after: string;
  status: OrderStatus;
  at: string;
  restaurant: string;
  /** The restaurant is needed to know which order this is. */
  named: boolean;
  /** Only on the line that says the order was placed. */
  total: number | null;
  /** The last word on an order that was already over. It gets no sentence. */
  brief: boolean;
  /** It arrived while the page was open. */
  live: boolean;
}

/** What this page has heard so far, so a step that arrives can keep its place. */
export interface Heard {
  /** The message that was last when the page first saw each step. Null when there was none. */
  steps: ReadonlyMap<string, { last: string | null; live: boolean }>;
  /** Orders that were already over when the page first heard of them. */
  over: ReadonlySet<string>;
}

const reached = (order: Order) => order.timeline.filter((step) => step.reached);
const stepKey = (order: Order, status: OrderStatus) => `${order.order_id}:${status}`;

/** `heard` is null while the page loads. Returns the same object when there is no news. */
export function hear(heard: Heard | null, orders: Order[], messages: GenieMessage[]): Heard {
  const steps = new Map(heard?.steps);
  const over = new Set(heard?.over);
  const last = messages.at(-1)?.id ?? null;
  for (const order of orders) {
    const news = reached(order).filter(({ status }) => !steps.has(stepKey(order, status)));
    if (news.length === reached(order).length && order.next_status === null) {
      over.add(order.order_id);
    }
    for (const { status } of news) {
      steps.set(stepKey(order, status), { last, live: heard !== null && last !== null });
    }
  }
  return heard && steps.size === heard.steps.size ? heard : { steps, over };
}

/** When this chat began, by the server's clock. Null when it is empty or nobody has answered yet. */
export function chatStart(messages: GenieMessage[]): number | null {
  const first = messages.find(({ metadata }) => metadata?.at)?.metadata?.at;
  return first ? Date.parse(first) : null;
}

/** The orders this chat may still have something to say about. */
export function ordersForChat(orders: Order[], messages: GenieMessage[]): Order[] {
  const start = chatStart(messages);
  return orders.filter((order) => {
    const last = reached(order).at(-1);
    return order.next_status !== null || (start !== null && last && Date.parse(last.at) >= start);
  });
}

/** The copy that knows more. An order never goes back a step, but an old copy can turn up late. */
export function furthest(a: Order, b: Order): Order {
  const progress = (order: Order) =>
    order.next_status === null ? Number.POSITIVE_INFINITY : reached(order).length;
  return progress(b) > progress(a) ? b : a;
}

const reports = ({ parts }: GenieMessage, orderId: string) =>
  parts.some((part) => part.type === "data-order" && part.data.order_id === orderId);

/**
 * The order steps this chat shows and the message each one follows. Every time compared here comes
 * from the server.
 */
export function orderLines({
  messages,
  orders,
  heard,
  writing,
}: {
  messages: GenieMessage[];
  orders: Order[];
  heard: Heard;
  /** Genie is answering the last message. */
  writing: boolean;
}): OrderLine[] {
  const start = chatStart(messages);
  if (start === null) return [];

  /** A reply starts right after its question, so whatever happens in between goes under the reply. */
  const endOfTurn = (index: number) =>
    messages[index]?.role === "user" && messages[index + 1]?.role === "assistant"
      ? index + 1
      : index;

  const lines = orders.flatMap((order): OrderLine[] => {
    const brief = heard.over.has(order.order_id);
    const steps = brief ? reached(order).slice(-1) : reached(order);
    return steps.flatMap(({ status, at }) => {
      const time = Date.parse(at);
      if (time < start) return [];

      const key = stepKey(order, status);
      const seen = heard.steps.get(key);
      const lastThen = endOfTurn(messages.findIndex(({ id }) => id === seen?.last));
      const index = seen?.live
        ? lastThen
        : endOfTurn(
            messages.findLastIndex(
              ({ metadata }) => metadata?.at && Date.parse(metadata.at) <= time,
            ),
          );
      const after = messages[index];
      if (!after) return [];

      const placed = status === "PLACED";
      if (placed) {
        // The reply being written may be about to report this order.
        if (writing && index === messages.length - 1) return [];
        // Only what was there by then counts. A line on screen should not vanish when Genie is
        // asked about the order later.
        if (messages.slice(0, lastThen + 1).some((message) => reports(message, order.order_id))) {
          return [];
        }
      }
      return [
        {
          key,
          orderId: order.order_id,
          after: after.id,
          status,
          at,
          restaurant: order.restaurant_name,
          named: brief || placed,
          total: placed ? order.total : null,
          brief,
          live: seen?.live ?? false,
        },
      ];
    });
  });

  const several = new Set(lines.map(({ orderId }) => orderId)).size > 1;
  return lines
    .map((line) => (several ? { ...line, named: true } : line))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
