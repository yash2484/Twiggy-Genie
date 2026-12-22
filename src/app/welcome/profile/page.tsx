import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountPage } from "@/components/account/account-page";
import { ProfileForm } from "@/components/account/profile-form";
import { sessionUserId } from "@/server/identity/auth";

export const metadata: Metadata = { title: "Your food rules" };

export default async function FirstProfilePage() {
  if (!(await sessionUserId(await headers()))) redirect("/welcome/sign-in");
  return (
    <AccountPage wide>
      <h1 className="mb-8 text-3xl">Set your food rules</h1>
      <ProfileForm initial={null} submitLabel="Save and start ordering" />
    </AccountPage>
  );
}
