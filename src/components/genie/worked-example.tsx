"use client";

import { Check } from "lucide-react";
import { Suspense, use, useEffect, useId, useState } from "react";
import type { WorkedExample as Worked } from "@/contract/worked-example";
import { Eta, Lines, Slip, Total, Warnings } from "../ticket/slip";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Said } from "./message";

export interface Example {
  question: string;
  /** Null when nothing fits or the search failed. It never rejects. */
  worked: Promise<Worked | null>;
}

/** One row that scrolls sideways on phones, where the cut-off one says there is more. */
export function Starters({
  starters,
  example,
  onChoose,
}: {
  starters: string[];
  example: Example;
  onChoose: (starter: string) => void;
}) {
  return (
    <ul className="relative -mx-4 mt-3 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      {starters.map((starter) => (
        <Starter key={starter} onChoose={onChoose}>
          {starter}
        </Starter>
      ))}
      {/* At the end, where it moves none of the others. */}
      <Suspense>
        <UnlessWorked example={example} onChoose={onChoose} />
      </Suspense>
    </ul>
  );
}

/** With no example to show, its question is still a starter like the others. */
function UnlessWorked({
  example,
  onChoose,
}: {
  example: Example;
  onChoose: (starter: string) => void;
}) {
  return use(example.worked) ? null : <Starter onChoose={onChoose}>{example.question}</Starter>;
}

function Starter({
  children,
  onChoose,
}: {
  children: string;
  onChoose: (starter: string) => void;
}) {
  return (
    <li className="flex max-w-[78vw] shrink-0 snap-start sm:max-w-full">
      <button
        type="button"
        onClick={() => onChoose(children)}
        className="min-h-11 rounded-control border border-line-strong bg-surface px-3.5 py-1.5 text-left font-medium text-leaf-800 leading-tight transition-colors hover:border-leaf-700 hover:bg-leaf-50"
      >
        {children}
      </button>
    </li>
  );
}

/** From a question to a slip that waits for a yes, worked out for this visitor by the server. */
export function WorkedExample({
  example,
  onTry,
}: {
  example: Example;
  onTry: (question: string) => void;
}) {
  // Nothing is below it, so it needs no placeholder to keep the page still.
  return (
    <Suspense>
      <WhenWorked worked={example.worked} onTry={onTry} />
    </Suspense>
  );
}

function WhenWorked({
  worked,
  onTry,
}: {
  worked: Promise<Worked | null>;
  onTry: (question: string) => void;
}) {
  const heading = useId();
  const first = useFirstShow();
  const example = use(worked);
  if (!example) return null;
  return (
    <section aria-labelledby={heading} className="mt-7 pb-8">
      <h2 id={heading} className="text-xl">
        An example with your food rules
      </h2>
      <p className="mt-1 text-ink-soft text-sm leading-snug">
        A real search for your profile, just now, without AI. It counts each dish once and adds
        nothing to your ticket.
      </p>
      <div className="mt-4 grid gap-y-4 sm:grid-cols-2 sm:grid-rows-[auto_1fr] sm:gap-x-8">
        <div>
          <Said>{example.question}</Said>
          <ul className="mt-3 space-y-1 text-sm leading-snug">
            {example.checks.map((check, index) => (
              <li
                key={check}
                className={cn("flex gap-2", first && "motion-safe:animate-settle")}
                style={first ? { animationDelay: `${index * 120}ms` } : undefined}
              >
                <Check aria-hidden className="mt-[0.2em] size-[1em] shrink-0 text-leaf-700" />
                <span className="numeric min-w-0 text-ink-soft">{check}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="sm:col-start-2 sm:row-span-2 sm:row-start-1">
          <Slip
            label="Example ticket"
            title={example.restaurant}
            aside={<Eta minutes={example.minutes} />}
            className={cn(first && "motion-safe:animate-print")}
          >
            <Lines items={[example.item]} />
            <Total amount={example.item.line_total} note={null} />
            <p className="narrow mt-4 inline-block -rotate-2 rounded-md border-2 border-carbon px-2.5 py-1 font-bold text-sm uppercase leading-tight tracking-wide">
              Waiting for your yes
            </p>
            <Warnings items={example.warnings} />
          </Slip>
        </div>
        <div>
          <Button variant="secondary" onClick={() => onTry(example.question)}>
            Ask Genie this
          </Button>
        </div>
      </div>
    </section>
  );
}

/** Set only in the browser. On the server it would be shared by every visitor. */
let shown = false;

/** The example plays once. After "New chat" or a visit to another page it is simply there. */
function useFirstShow(): boolean {
  const [first] = useState(() => !shown);
  useEffect(() => {
    shown = true;
  }, []);
  return first;
}
