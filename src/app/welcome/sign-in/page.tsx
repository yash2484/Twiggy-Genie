import type { Metadata } from "next";
import { AccountForm } from "@/components/account/account-form";
import { AccountPage } from "@/components/account/account-page";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <AccountPage>
      <AccountForm mode="sign-in" />
    </AccountPage>
  );
}
