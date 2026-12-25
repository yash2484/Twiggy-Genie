import type { ReactNode } from "react";
import { cn } from "../ui/cn";

/**
 * A piece of the ticket that can be printed: it opens to its full height, so that what is below moves
 * with it, and then its ink crosses it from the left. Its spacing belongs inside, to open with it.
 */
export function Printed({
  as: Piece = "li",
  print = false,
  flash = null,
  className,
  children,
}: {
  as?: "li" | "div";
  print?: boolean;
  /** Set to flash the paper behind it. Another value starts the flash again. */
  flash?: number | null;
  className: string;
  children: ReactNode;
}) {
  return (
    <Piece
      className={cn(
        "grid grid-cols-[minmax(0,1fr)]",
        print && "motion-safe:animate-print-open",
        className,
      )}
    >
      <div
        className={cn(
          "relative isolate min-h-0",
          // Clipped only while it prints, so focus rings are whole the rest of the time.
          print && "motion-safe:animate-print-ink motion-safe:overflow-hidden",
        )}
      >
        {flash !== null && (
          <span
            key={flash}
            aria-hidden
            className="pointer-events-none absolute -inset-x-2 inset-y-0 -z-10 rounded-control motion-safe:animate-flash"
          />
        )}
        {children}
      </div>
    </Piece>
  );
}
