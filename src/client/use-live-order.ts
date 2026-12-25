"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Order } from "@/contract/tools";
import { api } from "./api";

export const orderKey = (orderId: string) => ["order", orderId];

/** After a step is due, how long to wait before asking for it. */
const ASK_AFTER_MS = 400;
/** The same while a stream is open or being opened, which has the step first if it works at all. */
const STREAM_LATE_MS = 3_000;

/**
 * Follows an order over server-sent events. A stream can also fail without saying so, behind a proxy
 * that holds it back, so a step that is overdue is always asked for. Every answer restarts the wait.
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
      if (seconds == null) return false;
      return seconds * 1000 + (streamFailed ? ASK_AFTER_MS : STREAM_LATE_MS);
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
