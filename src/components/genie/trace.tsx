import { Ban, Check, ChevronRight, LoaderCircle } from "lucide-react";
import type { StepData } from "@/contract/chat";
import { cn } from "../ui/cn";

/** What Genie did, in order. Lines are written by the server from the real calls and results. */
export function Trace({ steps, live }: { steps: StepData[]; live: boolean }) {
  if (live || steps.length <= 3) return <Steps steps={steps} />;
  const refused = steps.filter((step) => step.status === "refused").length;
  return (
    <details className="group">
      <summary className="inline-flex min-h-9 list-none items-center gap-1.5 rounded-control text-ink-soft text-sm hover:text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          size={15}
          className="transition-transform duration-150 group-open:rotate-90"
        />
        <span className="numeric">
          {steps.length} steps{refused > 0 && `, ${refused} refused`}
        </span>
      </summary>
      <Steps steps={steps} />
    </details>
  );
}

function Steps({ steps }: { steps: StepData[] }) {
  return (
    <ol className="space-y-1 text-sm leading-snug">
      {steps.map((step, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: steps are only ever appended
        <li key={index} className="flex gap-2">
          <StepIcon status={step.status} />
          <span className="min-w-0 text-ink-soft">
            {step.label}
            {step.outcome && (
              <>
                {": "}
                <span className={cn(step.status === "refused" ? "text-danger" : "text-ink")}>
                  {step.outcome}
                </span>
              </>
            )}
            {step.ms !== null && (
              <span className="numeric whitespace-nowrap text-ink-soft">
                {" "}
                · {duration(step.ms)}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

const duration = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

function StepIcon({ status }: { status: StepData["status"] }) {
  const shared = "mt-[0.2em] size-[1em] shrink-0";
  if (status === "running") {
    return (
      <LoaderCircle aria-label="Working" className={cn(shared, "animate-spin text-leaf-700")} />
    );
  }
  if (status === "refused")
    return <Ban aria-label="Refused" className={cn(shared, "text-danger")} />;
  return <Check aria-label="Done" className={cn(shared, "text-leaf-700")} />;
}
