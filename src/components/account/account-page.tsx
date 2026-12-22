import Link from "next/link";
import type { ReactNode } from "react";
import { LogoMark } from "../shell/logo";

export function AccountPage({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="bg-leaf-900">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-5 sm:px-8">
          <Link
            href="/welcome"
            className="flex items-center gap-2 rounded-control text-lg text-white leading-none focus-visible:outline-canary"
          >
            <LogoMark className="size-8" />
            <span>
              <span className="font-bold">Twiggy</span> <span className="text-leaf-200">Genie</span>
            </span>
          </Link>
        </div>
      </header>
      <main className={`mx-auto px-5 pt-10 pb-20 sm:px-8 ${wide ? "max-w-2xl" : "max-w-md"}`}>
        {children}
      </main>
    </div>
  );
}
