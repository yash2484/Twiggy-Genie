import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ProfileProvider } from "@/client/profile-context";
import { QueryProvider } from "@/client/providers";
import { TicketProvider } from "@/client/ticket-provider";
import { AppShell } from "@/components/shell/app-shell";
import { paiseToRupees } from "@/domain/money";
import { getDb } from "@/server/db/client";
import { sessionUserId } from "@/server/identity/auth";
import { findProfile } from "@/server/identity/profiles";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const userId = await sessionUserId(await headers());
  if (!userId) redirect("/welcome");
  const row = await findProfile(getDb(), userId);
  if (!row) redirect("/welcome/profile");

  const profile = {
    city: row.city,
    area: row.addressLine,
    diet: row.diet,
    allergens: row.allergens,
    unverifiableAllergens: row.unverifiableAllergens,
    budget: row.budgetPaise === null ? null : paiseToRupees(row.budgetPaise),
  };
  return (
    <QueryProvider>
      <ProfileProvider profile={profile}>
        <TicketProvider activeOrder={null}>
          <AppShell profile={profile}>{children}</AppShell>
        </TicketProvider>
      </ProfileProvider>
    </QueryProvider>
  );
}
