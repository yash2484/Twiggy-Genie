import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ProfileProvider } from "@/client/profile-context";
import { QueryProvider } from "@/client/providers";
import { TicketProvider } from "@/client/ticket-provider";
import { AppShell } from "@/components/shell/app-shell";
import type { Order } from "@/contract/tools";
import { paiseToRupees } from "@/domain/money";
import { listOrders } from "@/server/commerce";
import { getDb } from "@/server/db/client";
import { withoutQueryValues } from "@/server/errors";
import { sessionUserId } from "@/server/identity/auth";
import { findProfile } from "@/server/identity/profiles";

/** The latest order, if it is still moving, so a reload keeps showing its progress. */
async function orderOnItsWay(userId: string): Promise<Order | null> {
  const [latest] = await withoutQueryValues(
    listOrders({ db: getDb(), userId, now: () => new Date() }),
  );
  return latest?.next_status ? latest : null;
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const userId = await sessionUserId(await headers());
  if (!userId) redirect("/welcome");
  const row = await withoutQueryValues(findProfile(getDb(), userId));
  if (!row) redirect("/welcome/profile");

  const profile = {
    city: row.city,
    area: row.addressLine,
    diet: row.diet,
    allergens: row.allergens,
    unverifiableAllergens: row.unverifiableAllergens,
    version: row.version,
    budget: row.budgetPaise === null ? null : paiseToRupees(row.budgetPaise),
  };
  return (
    <QueryProvider>
      <ProfileProvider profile={profile}>
        <TicketProvider activeOrder={await orderOnItsWay(userId)}>
          <AppShell profile={profile}>{children}</AppShell>
        </TicketProvider>
      </ProfileProvider>
    </QueryProvider>
  );
}
