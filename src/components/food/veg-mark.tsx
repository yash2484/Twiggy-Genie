import type { VegType } from "@/domain/diet";
import { cn } from "../ui/cn";

const LABEL: Record<VegType, string> = {
  veg: "Vegetarian",
  egg: "Contains egg",
  nonveg: "Non-vegetarian",
};

const TONE: Record<VegType, string> = {
  veg: "text-veg",
  egg: "text-egg",
  nonveg: "text-nonveg",
};

/** The mark printed on Indian food packaging: a dot for veg and egg, a triangle for non-veg. */
export function VegMark({ type, className }: { type: VegType; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      role="img"
      aria-label={LABEL[type]}
      className={cn("size-4 shrink-0", TONE[type], className)}
    >
      <rect
        x="1"
        y="1"
        width="14"
        height="14"
        rx="2"
        fill="white"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      {type === "nonveg" ? (
        <path d="M8 4.2 12 11.4H4Z" fill="currentColor" />
      ) : (
        <circle cx="8" cy="8" r="3.4" fill="currentColor" />
      )}
    </svg>
  );
}
