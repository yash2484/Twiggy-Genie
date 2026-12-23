"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ApiError, api } from "@/client/api";
import { authClient } from "@/client/auth-client";
import { type Invitation, MAX_FRIEND_NAME } from "@/contract/group";
import { allAllergens, type FoodRules, FoodRulesFields, NO_RULES } from "../account/food-rules";
import { withReturn } from "../account/return-path";
import { saveProfile } from "../account/save-profile";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { hostWord, InvitationHeading } from "./invitation-heading";
import { JoinColumn } from "./join-shell";

/**
 * Someone with a link and no food rules yet. One form makes them a guest, saves their rules and
 * joins the group, because the menu cannot be judged without the rules.
 */
export function FirstJoin({
  code,
  invitation,
  account,
}: {
  code: string;
  invitation: Invitation;
  /** Set when they have signed up but not said what they eat. */
  account: { name: string | null } | null;
}) {
  const router = useRouter();
  const [rules, setRules] = useState<FoodRules>(NO_RULES);
  /** A second try must not ask for a second guest account. */
  const [signedIn, setSignedIn] = useState(account !== null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const host = hostWord(invitation.host_name);

  async function join(name: string): Promise<string | null> {
    if (!rules.diet) return "Choose what you eat, so we can leave the rest out.";
    if (!signedIn) {
      const { error: refused } = await authClient.signIn.anonymous();
      if (refused) return refused.message ?? "We could not let you in as a guest. Try again.";
      setSignedIn(true);
    }
    const problem = await saveProfile({
      diet: rules.diet,
      allergens: allAllergens(rules),
      budget: null,
      // Only used if they order for themselves later. This order goes to the host.
      city: invitation.restaurant?.city ?? "Bengaluru",
      address: null,
      location: undefined,
    });
    if (problem) return problem;
    try {
      await api.join(code, { name });
      return null;
    } catch (reason) {
      return reason instanceof ApiError ? reason.message : "Something went wrong. Try again.";
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name"));
    setPending(true);
    setError(null);
    const problem = await join(name);
    if (problem) {
      setPending(false);
      return setError(problem);
    }
    // The page has a session and food rules now, so it comes back as the menu.
    router.refresh();
  }

  return (
    <JoinColumn>
      <InvitationHeading {...invitation} />
      {!signedIn && (
        <p className="mt-3 text-ink-soft">
          Have an account?{" "}
          <Link
            href={withReturn("/welcome/sign-in", `/join/${code}`)}
            className="font-semibold text-leaf-800 underline underline-offset-4"
          >
            Sign in
          </Link>{" "}
          and your food rules come with you.
        </p>
      )}
      <form onSubmit={submit} className="mt-9 max-w-xl space-y-9">
        <Field
          label="Your name"
          name="name"
          defaultValue={account?.name?.slice(0, MAX_FRIEND_NAME)}
          maxLength={MAX_FRIEND_NAME}
          autoComplete="given-name"
          required
          hint={`${host.start} sees it next to your dishes.`}
        />
        <FoodRulesFields value={rules} onChange={setRules} />
        {error && (
          <p role="alert" className="rounded-control bg-danger-soft px-3.5 py-3 text-danger">
            {error}
          </p>
        )}
        <div>
          <Button type="submit" size="lg" pending={pending}>
            See the menu
          </Button>
          <p className="mt-3 text-ink-soft text-sm">
            {host.start} sees the dishes you pick, not your food rules.
          </p>
        </div>
      </form>
    </JoinColumn>
  );
}
