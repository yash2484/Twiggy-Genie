import type { Metadata } from "next";
import Link from "next/link";
import { GuestStart } from "@/components/account/guest-start";
import { SampleTicket } from "@/components/account/sample-ticket";
import { LogoMark } from "@/components/shell/logo";

export const metadata: Metadata = { title: { absolute: "Twiggy Genie" } };

export default function WelcomePage() {
  return (
    <div className="min-h-dvh bg-leaf-900 text-white selection:bg-canary selection:text-leaf-950">
      <header className="mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
        <span className="flex items-center gap-2 text-xl leading-none">
          <LogoMark className="size-9" />
          <span>
            <span className="font-bold">Twiggy</span> <span className="text-leaf-200">Genie</span>
          </span>
        </span>
        <Link
          href="/welcome/sign-in"
          className="inline-flex min-h-11 items-center rounded-control px-4 font-semibold hover:bg-white/10 focus-visible:outline-canary"
        >
          Sign in
        </Link>
      </header>
      <main className="mx-auto grid max-w-6xl items-center gap-x-16 gap-y-14 px-5 pt-8 pb-20 sm:px-8 lg:min-h-[calc(100dvh-9rem)] lg:grid-cols-[minmax(0,1fr)_23rem] lg:pt-0 lg:pb-4">
        <div className="max-w-xl">
          <h1 className="font-bold text-5xl leading-[1.02] sm:text-6xl">
            Say what you feel like eating.
          </h1>
          <p className="mt-5 max-w-lg text-leaf-200 text-xl leading-snug">
            Genie finds dishes that fit your diet, allergies and budget. Nothing is ordered until
            you say yes.
          </p>
          <h2 className="mt-10 mb-3 text-xl">Try it as a guest who eats</h2>
          <GuestStart />
          <p className="mt-6 text-leaf-200">
            Or{" "}
            <Link
              href="/welcome/sign-up"
              className="font-semibold text-white underline decoration-canary underline-offset-4 focus-visible:outline-canary"
            >
              create an account
            </Link>{" "}
            with your own food rules. Restaurants, orders and deliveries here are simulated.
          </p>
        </div>
        <SampleTicket />
      </main>
      <footer className="mx-auto flex h-16 max-w-6xl items-center px-5 sm:px-8">
        <Link
          href="/credits"
          className="inline-flex min-h-11 items-center rounded-control text-leaf-200 text-sm underline underline-offset-4 hover:text-white focus-visible:outline-canary"
        >
          Photo credits
        </Link>
      </footer>
    </div>
  );
}
