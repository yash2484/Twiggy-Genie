import type { Metadata } from "next";
import { AccountForm } from "@/components/account/account-form";
import { AccountPage } from "@/components/account/account-page";
import { returnPath } from "@/components/account/return-path";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignUpPage({ searchParams }: PageProps<"/welcome/sign-up">) {
  return (
    <AccountPage>
      <AccountForm mode="sign-up" returnTo={returnPath((await searchParams).next)} />
    </AccountPage>
  );
}
