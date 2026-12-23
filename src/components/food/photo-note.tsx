import Link from "next/link";

/** Below any list with dish photos. The labels are checked, and a photo proves nothing. */
export function PhotoNote() {
  return (
    <p className="mt-8 max-w-prose text-ink-soft text-sm">
      Photos show the kind of dish, not this kitchen's own. For allergies, go by the labels.{" "}
      <Link href="/credits" className="underline underline-offset-4 hover:text-ink">
        Photo credits
      </Link>
    </p>
  );
}
