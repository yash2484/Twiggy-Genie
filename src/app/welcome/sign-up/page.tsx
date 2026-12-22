import type { Metadata } from "next";
import { AccountForm } from "@/components/account/account-form";
import { AccountPage } from "@/components/account/account-page";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <AccountPage>
      <AccountForm mode="sign-up" />
    </AccountPage>
  );
}
