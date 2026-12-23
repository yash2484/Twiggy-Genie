import type { Metadata } from "next";
import { ProfilePanel } from "@/components/account/profile-panel";
import { returnPath } from "@/components/account/return-path";

export const metadata: Metadata = { title: "Your food rules" };

export default async function ProfilePage({ searchParams }: PageProps<"/profile">) {
  return <ProfilePanel returnTo={returnPath((await searchParams).next)} />;
}
