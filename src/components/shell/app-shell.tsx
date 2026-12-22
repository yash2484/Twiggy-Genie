import Link from "next/link";
import type { ReactNode } from "react";
import { LogoMark } from "./logo";
import { BottomNav, TopNav } from "./nav";
import { type ProfileFacts, ProfileSummary } from "./profile-summary";
import { TicketColumn, TicketStrip } from "./ticket-dock";

export function AppShell({ profile, children }: { profile: ProfileFacts; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-canary px-4 py-2 font-semibold text-leaf-950 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 bg-leaf-900 text-white">
        <div className="mx-auto flex h-16 max-w-[84rem] items-center gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 rounded-control text-lg leading-none focus-visible:outline-canary"
          >
            <LogoMark className="size-8" />
            <span className="hidden sm:block">
              <span className="font-bold">Twiggy</span> <span className="text-leaf-200">Genie</span>
            </span>
            <span className="sr-only sm:hidden">Twiggy Genie</span>
          </Link>
          <TopNav />
          <div className="ml-auto min-w-0">
            <ProfileSummary profile={profile} />
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-[84rem] flex-1">
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          {children}
        </main>
        <TicketColumn />
      </div>
      <div className="sticky bottom-0 z-20">
        <TicketStrip />
        <BottomNav />
      </div>
    </div>
  );
}
