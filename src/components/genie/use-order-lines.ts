import { useQueries } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "@/client/api";
import { useTicket } from "@/client/ticket-provider";
import { orderKey } from "@/client/use-live-order";
import type { GenieMessage } from "@/contract/chat";
import type { Order } from "@/contract/tools";
import { chatStart, furthest, hear, type OrderLine, orderLines } from "./order-lines";

/**
 * The order steps to show in the chat, and the orders the chat has to follow for that. The ticket
 * follows one order by itself, and its news reaches the chat through the same cache.
 */
export function useOrderLines(
  messages: GenieMessage[],
  writing: boolean,
  loaded: Order[],
): { lines: OrderLine[]; toFollow: Order[] } {
  const { heardOrders, followedId, setChatReports } = useTicket();
  const known = new Map<string, Order>();
  for (const order of [...loaded, ...heardOrders]) {
    const other = known.get(order.order_id);
    known.set(order.order_id, other ? furthest(other, order) : order);
  }
  // Only reads what the streams bring in. It never asks the server itself.
  const live = useQueries({
    queries: [...known].map(([id, order]) => ({
      queryKey: orderKey(id),
      queryFn: () => api.order(id),
      initialData: order,
      enabled: false,
    })),
  });
  const orders = [...known.values()].map((order, index) => {
    const latest = live[index]?.data;
    return latest ? furthest(order, latest) : order;
  });

  const [heard, setHeard] = useState(() => hear(null, orders, messages));
  const heardNow = hear(heard, orders, messages);
  if (heardNow !== heard) setHeard(heardNow);

  const reports = chatStart(messages) !== null;
  useEffect(() => {
    setChatReports(reports);
    return () => setChatReports(false);
  }, [reports, setChatReports]);

  return {
    lines: orderLines({ messages, orders, heard: heardNow, writing }),
    toFollow: orders.filter((order) => order.next_status !== null && order.order_id !== followedId),
  };
}
