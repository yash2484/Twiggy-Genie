"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Order } from "@/contract/tools";
import { api } from "./api";

export const orderKey = (orderId: string) => ["order", orderId];

/**
 * Follows an order over server-sent events. If the stream cannot be opened at all, it asks again
 * just after the next step is due, so the ticket keeps moving either way.
 */
export function useLiveOrder(orderId: string | null, initial: Order | null): Order | undefined {
  const queryClient = useQueryClient();
  const [streamFailed, setStreamFailed] = useState(false);
  const { data: order } = useQuery({
    queryKey: orderKey(orderId ?? "none"),
    queryFn: () => api.order(orderId ?? ""),
    enabled: orderId !== null,
    initialData: initial?.order_id === orderId ? (initial ?? undefined) : undefined,
    refetchInterval: ({ state }) => {
      const seconds = state.data?.next_status_in_seconds;
      return !streamFailed || seconds == null ? false : seconds * 1000 + 400;
    },
  });
  const moving = order ? order.next_status !== null : false;

  useEffect(() => {
    if (!orderId || !moving) return;
    setStreamFailed(false);
    const stream = new EventSource(`/api/orders/${orderId}/events`);
    stream.addEventListener("order", (event) => {
      queryClient.setQueryData(orderKey(orderId), JSON.parse(event.data) as Order);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    });
    stream.onerror = () => {
      // While it is CONNECTING the browser is already trying again.
      if (stream.readyState === EventSource.CLOSED) setStreamFailed(true);
    };
    return () => stream.close();
  }, [orderId, moving, queryClient]);

  return order;
}
