"use client";

import { ChevronUp, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Amount } from "../ticket/amount";
import { cn } from "../ui/cn";

export interface Strip {
  label: string;
  /** Null when the strip is only there to open the sheet. */
  amount: number | null;
  pink?: boolean;
  /** Set when the amount is the open cart's total, which is shown as the cart changes. */
  cart?: {
    from: number | null;
    /** Said in place of the label for a moment. */
    added: { dish: string; rest: string } | null;
  };
}

/** Phones: a torn strip of the ticket above the tabs, which opens the whole thing. */
export function TicketSheet({
  strip,
  reveals = 0,
  onOpen,
  children,
}: {
  /** Null when there is nothing worth a strip. */
  strip: Strip | "" | null;
  /** Going up opens the sheet. */
  reveals?: number;
  /** A tap on the strip is about to open the sheet. */
  onOpen?: () => void;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page should not open under the sheet
  useEffect(() => dialog.current?.close(), [pathname]);

  useEffect(() => {
    // On a wide screen the ticket is already in view, and a modal inside a hidden parent traps focus.
    const sheet = dialog.current;
    if (reveals > 0 && sheet?.parentElement?.offsetParent && !sheet.open) sheet.showModal();
  }, [reveals]);

  return (
    <div className="lg:hidden">
      {strip && (
        <StripButton
          strip={strip}
          onClick={() => {
            onOpen?.();
            dialog.current?.showModal();
          }}
        />
      )}
      <dialog
        ref={dialog}
        aria-label="Your ticket"
        className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-panel bg-ground px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-sheet backdrop:bg-leaf-950/55 sm:mx-auto sm:max-w-md"
      >
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="grid size-11 place-items-center rounded-control text-ink-soft hover:bg-leaf-100"
          >
            <X aria-hidden size={20} />
            <span className="sr-only">Close ticket</span>
          </button>
        </div>
        {children}
      </dialog>
    </div>
  );
}

/** Mounted only while there is a strip, so it knows whether an add is what brought it up. */
function StripButton({ strip, onClick }: { strip: Strip; onClick: () => void }) {
  const added = strip.cart?.added;
  const [arrives, setArrives] = useState(Boolean(added));
  // Spent once the words are gone, so that the next add does not slide it up again.
  if (arrives && !added) setArrives(false);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-13 w-full items-center justify-between gap-3 border-t px-4 text-left text-carbon",
        strip.pink ? "border-pink-edge bg-pink" : "border-canary-edge bg-canary",
        arrives && "motion-safe:animate-strip-up",
      )}
    >
      {added ? (
        <span className="flex min-w-0 font-semibold">
          <span className="truncate">{added.dish}</span>
          <span className="shrink-0 whitespace-pre">{added.rest}</span>
        </span>
      ) : (
        <span className="min-w-0 font-semibold first-letter:uppercase">{strip.label}</span>
      )}
      <span className="numeric flex shrink-0 items-center gap-1.5 font-bold text-lg">
        {strip.amount !== null && (
          // Another kind of strip is another amount, not this one counting.
          <Amount
            key={strip.cart ? "cart" : "other"}
            value={strip.amount}
            from={strip.cart?.from}
          />
        )}
        <ChevronUp aria-hidden size={18} />
        <span className="sr-only">Open ticket</span>
      </span>
    </button>
  );
}
