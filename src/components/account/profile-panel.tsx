"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/client/auth-client";
import { useProfile } from "@/client/profile-context";
import { Button } from "../ui/button";
import { ProfileForm } from "./profile-form";
import { TasteNotes } from "./taste-notes";

export function ProfilePanel({ returnTo }: { returnTo: string }) {
  const router = useRouter();
  const profile = useProfile();

  async function signOut() {
    await authClient.signOut();
    router.push("/welcome");
    router.refresh();
  }

  return (
    <div className="px-4 pt-6 pb-16 sm:px-6">
      <h1 className="text-3xl">Your food rules</h1>
      <p className="mt-2 mb-8 max-w-prose text-ink-soft">
        Every search and order is held to these, whichever way you order. Saving a change cancels
        any quote you have open.
      </p>
      <ProfileForm
        key={profile.version}
        initial={profile}
        submitLabel="Save changes"
        returnTo={returnTo}
      />
      <TasteNotes />
      <div className="mt-12 max-w-xl border-line border-t pt-6">
        <Button variant="secondary" onClick={signOut}>
          Sign out
        </Button>
        <p className="mt-6">
          <Link
            href="/credits"
            className="inline-flex min-h-11 items-center rounded-control text-ink-soft text-sm underline underline-offset-4 hover:text-ink"
          >
            Photo credits
          </Link>
        </p>
      </div>
    </div>
  );
}
