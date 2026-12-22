import type { Metadata } from "next";
import { Menu } from "@/components/explore/menu";

export const metadata: Metadata = { title: "Menu" };

export default async function MenuPage({ params }: PageProps<"/explore/[id]">) {
  const { id } = await params;
  return <Menu restaurantId={id} />;
}
