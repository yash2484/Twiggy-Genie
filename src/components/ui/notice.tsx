import type { ReactNode } from "react";

/** Empty and error states: what happened, then what to do about it. */
export function Notice({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="max-w-prose py-10">
      <h2 className="text-xl">{title}</h2>
      <div className="mt-2 text-ink-soft">{children}</div>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
