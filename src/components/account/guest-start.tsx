"use client";

import { ArrowRight, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/client/auth-client";
import { GUEST_PRESETS } from "./presets";
import { type ProfileBody, saveProfile } from "./save-profile";

export function GuestStart() {
  const router = useRouter();
  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(title: string, profile: ProfileBody) {
    setStarting(title);
    setError(null);
    const { error: signInError } = await authClient.signIn.anonymous();
    const problem = signInError
      ? (signInError.message ?? "We could not start a guest visit. Try again.")
      : await saveProfile(profile);
    if (problem) {
      setStarting(null);
      return setError(problem);
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div>
      <ul className="space-y-2.5">
        {GUEST_PRESETS.map(({ title, detail, profile }) => (
          <li key={title}>
            <button
              type="button"
              disabled={starting !== null}
              onClick={() => start(title, profile)}
              className="group flex min-h-16 w-full items-center justify-between gap-4 rounded-control bg-white/8 px-4 py-3 text-left transition-colors hover:bg-white/14 focus-visible:outline-canary disabled:opacity-60"
            >
              <span>
                <span className="block font-semibold text-lg text-white leading-snug">{title}</span>
                <span className="numeric block text-leaf-200 leading-snug">{detail}</span>
              </span>
              {starting === title ? (
                <LoaderCircle aria-hidden size={20} className="shrink-0 animate-spin text-canary" />
              ) : (
                <ArrowRight
                  aria-hidden
                  size={20}
                  className="shrink-0 text-canary transition-transform group-hover:translate-x-0.5"
                />
              )}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 rounded-control bg-danger-soft px-3.5 py-3 text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
