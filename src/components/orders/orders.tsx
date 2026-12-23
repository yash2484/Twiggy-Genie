"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api } from "@/client/api";
import { useTicket } from "@/client/ticket-provider";
import type { Order, OrderStatus } from "@/contract/tools";
import { price } from "../food/format";
import { Button, buttonClass } from "../ui/button";
import { cn } from "../ui/cn";
import { Notice } from "../ui/notice";
import { Skeleton } from "../ui/skeleton";

const STATUS: Record<OrderStatus, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

const day = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export function Orders() {
  const { unsure } = useTicket();
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ["orders"],
    queryFn: api.orders,
    refetchInterval: ({ state }) =>
      state.data?.orders.some((order) => order.next_status !== null) ? 10_000 : false,
  });

  return (
    <div className="px-4 pt-6 pb-16 sm:px-6">
      <h1 className="text-3xl">Orders</h1>
      {error ? (
        <Notice
          title="We could not load your orders"
          action={<Button onClick={() => refetch()}>Try again</Button>}
        >
          {error.message}
        </Notice>
      ) : isPending ? (
        <div className="mt-6 space-y-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : data.orders.length === 0 && unsure ? (
        // The ticket sends people here to find out, and "no orders" could be a lie.
        <Notice
          title="We cannot tell yet if your order went through"
          action={
            <Button pending={isFetching} onClick={() => refetch()}>
              Look again
            </Button>
          }
        >
          The answer to your last order got lost on the way. If it went through, it will show up
          here.
        </Notice>
      ) : data.orders.length === 0 ? (
        <Notice
          title="No orders yet"
          action={
            <Link href="/explore" className={buttonClass()}>
              Find something to eat
            </Link>
          }
        >
          Orders you place here, or from another assistant connected to your account, show up on
          this page.
        </Notice>
      ) : (
        <ul className="mt-5 divide-y divide-line border-line border-y">
          {data.orders.map((order) => (
            <OrderRow key={order.order_id} order={order} />
          ))}
        </ul>
      )}
    </div>
  );
}

const describeLine = (item: Order["items"][number]) =>
  `${item.quantity} × ${item.name}${item.for ? ` for ${item.for}` : ""}`;

function OrderRow({ order }: { order: Order }) {
  const { showOrder } = useTicket();
  const active = order.next_status !== null;
  return (
    <li className="flex items-start justify-between gap-4 py-5 sm:gap-6">
      <div className="min-w-0 flex-1">
        <h2 className="text-xl">{order.restaurant_name}</h2>
        <p className="numeric mt-1 text-ink-soft">{day.format(new Date(order.placed_at))}</p>
        <p className="mt-2">{order.items.map(describeLine).join(", ")}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <span className="numeric font-semibold text-lg leading-none">{price(order.total)}</span>
        <span
          className={cn(
            "font-semibold",
            order.status === "CANCELLED"
              ? "text-danger"
              : active
                ? "text-leaf-700"
                : "text-ink-soft",
          )}
        >
          {STATUS[order.status]}
        </span>
        {active && (
          <Button variant="secondary" size="sm" onClick={() => showOrder(order)}>
            Show on ticket
          </Button>
        )}
      </div>
    </li>
  );
}
