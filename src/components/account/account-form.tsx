"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { authClient } from "@/client/auth-client";
import { MAX_NAME_LENGTH } from "@/contract/text";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { withReturn } from "./return-path";

const COPY = {
  "sign-up": {
    title: "Create an account",
    submit: "Create account",
    swap: "Already have one?",
    swapLink: "Sign in",
    swapHref: "/welcome/sign-in",
  },
  "sign-in": {
    title: "Sign in",
    submit: "Sign in",
    swap: "New here?",
    swapLink: "Create an account",
    swapHref: "/welcome/sign-up",
  },
} as const;

export function AccountForm({ mode, returnTo }: { mode: keyof typeof COPY; returnTo: string }) {
  const router = useRouter();
  const copy = COPY[mode];
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    setPending(true);
    setError(null);
    const result =
      mode === "sign-up"
        ? await authClient.signUp.email({ email, password, name: String(form.get("name")) })
        : await authClient.signIn.email({ email, password });
    if (result.error) {
      setPending(false);
      return setError(result.error.message ?? "That did not work. Try again.");
    }
    // A new account has no food rules yet, and the app sends it to set them.
    router.push(returnTo);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <h1 className="text-3xl">{copy.title}</h1>
      {mode === "sign-up" && (
        <Field label="Name" name="name" autoComplete="name" maxLength={MAX_NAME_LENGTH} required />
      )}
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
        minLength={8}
        required
        hint={mode === "sign-up" ? "At least 8 characters" : undefined}
      />
      {error && (
        <p role="alert" className="rounded-control bg-danger-soft px-3.5 py-3 text-danger">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" pending={pending} className="w-full">
        {copy.submit}
      </Button>
      <p className="text-ink-soft">
        {copy.swap}{" "}
        <Link
          href={withReturn(copy.swapHref, returnTo)}
          className="font-semibold text-leaf-800 underline underline-offset-4"
        >
          {copy.swapLink}
        </Link>
      </p>
    </form>
  );
}
