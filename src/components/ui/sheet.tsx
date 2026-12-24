"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

/**
 * A short choice on top of the page: from the bottom edge on a phone, in the middle on anything
 * wider. Render it to open it. `onClose` runs after the browser has given focus back.
 */
export function Sheet({
  title,
  onClose,
  footer,
  children,
}: {
  title: ReactNode;
  onClose: () => void;
  /** Gets the function that closes the sheet. Stays in view while the rest scrolls. */
  footer?: (close: () => void) => ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = () => dialog.current?.close();

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a modal dialog
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      // The content covers the whole dialog, so a click on the dialog itself is on the backdrop.
      onClick={(event) => event.target === event.currentTarget && close()}
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] [--covered:0px] w-full max-w-none overscroll-contain rounded-t-panel bg-surface text-ink shadow-sheet transition backdrop:bg-leaf-950/55 open:flex sm:inset-0 sm:m-auto sm:h-fit sm:max-w-md sm:rounded-panel starting:translate-y-5 starting:opacity-0"
    >
      <div className="flex min-h-0 w-full flex-col">
        <header className="flex items-start justify-between gap-3 border-line border-b py-2.5 pr-2.5 pl-5">
          <h2 id={titleId} className="py-2.5 text-xl">
            {title}
          </h2>
          <button
            type="button"
            onClick={close}
            className="grid size-11 shrink-0 place-items-center rounded-control text-ink-soft hover:bg-leaf-100"
          >
            <X aria-hidden size={20} />
            <span className="sr-only">Close</span>
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          {children}
        </div>
        {footer && (
          <footer className="border-line border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {footer(close)}
          </footer>
        )}
      </div>
    </dialog>
  );
}
