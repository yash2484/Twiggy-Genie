import Link from "next/link";
import type { ReactNode } from "react";
import { LogoMark } from "../shell/logo";
import { type ProfileFacts, ProfileSummary } from "../shell/profile-summary";

/** The app's top bar without its tabs: a friend is here for one menu. */
export function JoinShell({
  code,
  profile,
  children,
}: {
  code: string;
  profile: ProfileFacts | null;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 bg-leaf-900 text-white">
        <div className="mx-auto flex h-16 max-w-[84rem] items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 rounded-control text-lg leading-none focus-visible:outline-canary"
          >
            <LogoMark className="size-8" />
            <span className={profile ? "hidden sm:block" : undefined}>
              <span className="font-bold">Twiggy</span> <span className="text-leaf-200">Genie</span>
            </span>
            {profile && <span className="sr-only sm:hidden">Twiggy Genie</span>}
          </Link>
          {profile && <ProfileSummary profile={profile} returnTo={`/join/${code}`} />}
        </div>
      </header>
      {children}
    </div>
  );
}

/** A single column, for everything that is not the menu. */
export function JoinColumn({ children }: { children: ReactNode }) {
  return <main className="mx-auto w-full max-w-2xl px-5 pt-10 pb-20 sm:px-8">{children}</main>;
}
