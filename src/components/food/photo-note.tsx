import Link from "next/link";
import { cn } from "../ui/cn";

/** Below any list with dish photos. The labels are checked, and a photo proves nothing. */
export function PhotoNote({ className = "mt-8" }: { className?: string }) {
  return (
    <p className={cn("max-w-prose text-ink-soft text-sm", className)}>
      Photos show the kind of dish, not this kitchen's own. For allergies, go by the labels.{" "}
      <Link href="/credits" className="underline underline-offset-4 hover:text-ink">
        Photo credits
      </Link>
    </p>
  );
}
