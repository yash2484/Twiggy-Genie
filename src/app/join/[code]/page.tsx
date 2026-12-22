import type { Metadata } from "next";
import { headers } from "next/headers";
import { profileFacts } from "@/app/profile-facts";
import { QueryProvider } from "@/client/providers";
import { LinkEnded } from "@/components/join/ended";
import { FirstJoin } from "@/components/join/first-join";
import { GroupOrder } from "@/components/join/group-order";
import { JoinShell } from "@/components/join/join-shell";
import { findInvitation } from "@/server/commerce";
import { getDb } from "@/server/db/client";
import { withoutQueryValues } from "@/server/errors";
import { sessionUser } from "@/server/identity/auth";
import { findProfile } from "@/server/identity/profiles";

export const metadata: Metadata = {
  title: "Order together",
  description: "Pick your own dishes. They go on one order with everyone else's.",
  // The address is the invitation, so it should not turn up in a search or a referrer.
  robots: { index: false },
  referrer: "same-origin",
};

/** Where a group order's link leads. The host's own side of it is on their ticket. */
export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const { code } = await params;
  const db = getDb();
  const user = await sessionUser(await headers());
  const profile = user && (await withoutQueryValues(findProfile(db, user.id)));

  if (profile) {
    const facts = profileFacts(profile);
    return (
      <JoinShell code={code} profile={facts}>
        <QueryProvider>
          <GroupOrder code={code} name={user.name} allergens={facts.allergens} />
        </QueryProvider>
      </JoinShell>
    );
  }

  const invitation = await withoutQueryValues(findInvitation({ db, now: () => new Date() }, code));
  return (
    <JoinShell code={code} profile={null}>
      {invitation ? (
        <FirstJoin code={code} invitation={invitation} account={user} />
      ) : (
        <LinkEnded />
      )}
    </JoinShell>
  );
}
