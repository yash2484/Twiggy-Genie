"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { cn } from "./cn";

interface RailState {
  ref: RefObject<HTMLUListElement | null>;
  /** Whether anything is out of view on that side. */
  before: boolean;
  after: boolean;
}

/** A row that scrolls sideways when it does not fit. `items` is how many it holds. */
export function useRail(items: number): RailState {
  const ref = useRef<HTMLUListElement>(null);
  const [hidden, setHidden] = useState({ before: false, after: false });

  // biome-ignore lint/correctness/useExhaustiveDependencies: another number of items is another width to measure
  useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const measure = () => {
      // Browsers round these, so a pixel or two of difference is still the end.
      const before = row.scrollLeft > 2;
      const after = row.scrollLeft < row.scrollWidth - row.clientWidth - 2;
      setHidden((was) => (was.before === before && was.after === after ? was : { before, after }));
    };
    // Also measures once at the start, or when a row that was off screen is first drawn.
    const resized = new ResizeObserver(measure);
    resized.observe(row);
    row.addEventListener("scroll", measure, { passive: true });
    return () => {
      resized.disconnect();
      row.removeEventListener("scroll", measure);
    };
  }, [items]);

  return { ref, ...hidden };
}

/**
 * Runs to the screen's edge on a phone, so the cut-off card says there is more. `relative` keeps
 * text that is only for screen readers inside the row, or it would widen the whole page.
 */
export function Rail({ rail, children }: { rail: RailState; children: ReactNode }) {
  return (
    <ul
      ref={rail.ref}
      className="relative -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 py-1 [scrollbar-width:none] motion-safe:scroll-smooth sm:-mx-1 sm:scroll-px-1 sm:gap-4 sm:px-1"
    >
      {children}
    </ul>
  );
}

/** For a mouse. Not shown when everything fits, nor on phones, where a finger does this. */
export function RailArrows({ rail, name }: { rail: RailState; name: string }) {
  if (!rail.before && !rail.after) return null;
  const go = (direction: 1 | -1) => {
    const row = rail.ref.current;
    row?.scrollBy({ left: direction * row.clientWidth * 0.8 });
  };
  return (
    <div className="hidden gap-1.5 sm:flex">
      <Arrow label={`Earlier dishes from ${name}`} on={rail.before} onClick={() => go(-1)}>
        <ChevronLeft aria-hidden size={18} />
      </Arrow>
      <Arrow label={`More dishes from ${name}`} on={rail.after} onClick={() => go(1)}>
        <ChevronRight aria-hidden size={18} />
      </Arrow>
    </div>
  );
}

function Arrow({
  label,
  on,
  onClick,
  children,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      // Not `disabled`: at the end of the row that would drop the keyboard's place on the page.
      aria-disabled={!on}
      onClick={on ? onClick : undefined}
      className={cn(
        "grid size-9 place-items-center rounded-full border transition-colors",
        on
          ? "border-line-strong bg-surface text-leaf-800 hover:border-leaf-700 hover:bg-leaf-50"
          : "cursor-default border-line text-line-strong",
      )}
    >
      {children}
    </button>
  );
}
