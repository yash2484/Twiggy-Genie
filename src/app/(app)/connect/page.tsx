import type { Metadata } from "next";
import { Connect } from "@/components/connect/connect";
import { toolContract } from "@/contract/tools";
import { env } from "@/server/env";

export const metadata: Metadata = { title: "Connect" };

export default function ConnectPage() {
  const tools = Object.entries(toolContract).map(([name, { title }]) => ({ name, title }));
  return <Connect endpoint={`${env().APP_URL}/mcp`} tools={tools} />;
}
