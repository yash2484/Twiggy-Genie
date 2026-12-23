import type { Metadata } from "next";
import { AccountForm } from "@/components/account/account-form";
import { AccountPage } from "@/components/account/account-page";
import { returnPath } from "@/components/account/return-path";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/welcome/sign-in">) {
  return (
    <AccountPage>
      <AccountForm mode="sign-in" returnTo={returnPath((await searchParams).next)} />
    </AccountPage>
  );
}
