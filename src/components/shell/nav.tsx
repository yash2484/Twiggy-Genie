"use client";

import { Compass, MessageCircle, Plug, ReceiptText } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "../ui/cn";

const LINKS = [
  { href: "/", label: "Genie", icon: MessageCircle },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/orders", label: "Orders", icon: ReceiptText },
  { href: "/connect", label: "Connect", icon: Plug },
] as const;

function isCurrent(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function TopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden h-full items-stretch gap-1 md:flex">
      {LINKS.map(({ href, label }) => {
        const current = isCurrent(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "relative flex items-center px-3.5 font-medium transition-colors focus-visible:outline-canary",
              current
                ? "text-white after:absolute after:inset-x-3.5 after:bottom-0 after:h-[3px] after:rounded-t-full after:bg-canary"
                : "text-leaf-200 hover:text-white",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="grid grid-cols-4 border-line border-t bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {LINKS.map(({ href, label, icon: Icon }) => {
        const current = isCurrent(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-1 text-xs leading-none",
              current ? "font-bold text-leaf-800" : "font-medium text-ink-soft",
            )}
          >
            <Icon aria-hidden size={21} strokeWidth={current ? 2.4 : 1.9} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
