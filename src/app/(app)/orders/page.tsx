import type { Metadata } from "next";
import { Orders } from "@/components/orders/orders";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return <Orders />;
}
