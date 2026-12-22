import { LoaderCircle } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

const VARIANTS = {
  primary:
    "bg-leaf-800 text-white hover:bg-leaf-900 active:bg-leaf-950 disabled:bg-line disabled:text-ink-soft",
  secondary:
    "border border-line-strong bg-surface text-ink hover:border-leaf-700 hover:bg-leaf-50 active:bg-leaf-100 disabled:text-ink-soft disabled:hover:bg-surface",
  quiet: "text-leaf-800 hover:bg-leaf-100 active:bg-leaf-200 disabled:text-ink-soft",
  /** For use on the ticket, where the paper colour has to show through. */
  carbon:
    "border border-carbon/45 text-carbon hover:border-carbon hover:bg-carbon/8 active:bg-carbon/14 disabled:opacity-50",
  danger: "text-danger hover:bg-danger-soft active:bg-danger/15 disabled:text-ink-soft",
} as const;

const SIZES = {
  sm: "min-h-9 px-3 text-sm",
  md: "min-h-11 px-4 text-base",
  lg: "min-h-13 px-5 text-lg",
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  pending?: boolean;
}

export function buttonClass(
  variant: keyof typeof VARIANTS = "primary",
  size: keyof typeof SIZES = "md",
): string {
  return cn(
    "inline-flex select-none items-center justify-center gap-2 rounded-control font-semibold leading-none transition-colors disabled:cursor-not-allowed",
    VARIANTS[variant],
    SIZES[size],
  );
}

export function Button({
  variant,
  size,
  pending = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cn(buttonClass(variant, size), className)}
    >
      {pending && <LoaderCircle aria-hidden className="size-[1.1em] animate-spin" />}
      {children}
    </button>
  );
}
