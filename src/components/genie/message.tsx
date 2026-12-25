import Link from "next/link";
import type { ReactNode } from "react";
import type { GenieMessage, StepData } from "@/contract/chat";
import { Button, buttonClass } from "../ui/button";
import { Suggestions } from "./suggestions";
import { Trace } from "./trace";

type Block =
  { kind: "steps"; steps: StepData[] } | { kind: "part"; part: GenieMessage["parts"][number] };

/** Neighbouring steps read as one list. */
function toBlocks(parts: GenieMessage["parts"]): Block[] {
  const blocks: Block[] = [];
  for (const part of parts) {
    const last = blocks.at(-1);
    if (part.type !== "data-step") blocks.push({ kind: "part", part });
    else if (last?.kind === "steps") last.steps.push(part.data);
    else blocks.push({ kind: "steps", steps: [part.data] });
  }
  return blocks;
}

export function Message({
  message,
  live,
  photoNote,
  onChoose,
}: {
  message: GenieMessage;
  /** Still being written. */
  live: boolean;
  photoNote: boolean;
  /** Only for the last message: an old question can no longer be answered. */
  onChoose: ((answer: string) => void) | null;
}) {
  if (message.role === "user") {
    return (
      <Said>{message.parts.map((part) => (part.type === "text" ? part.text : "")).join("")}</Said>
    );
  }
  return (
    <div className="space-y-3">
      <span className="sr-only">Genie: </span>
      {toBlocks(message.parts).map((block, index) => {
        // biome-ignore-start lint/suspicious/noArrayIndexKey: blocks are only ever appended
        if (block.kind === "steps") return <Trace key={index} steps={block.steps} live={live} />;
        const { part } = block;
        switch (part.type) {
          case "text":
            return part.text.trim() === "" ? null : (
              <p key={index} className="max-w-prose whitespace-pre-line text-lg leading-snug">
                {part.text.replaceAll("**", "").trim()}
              </p>
            );
          case "data-dishes":
            return <Suggestions key={index} dishes={part.data.dishes} photoNote={photoNote} />;
          case "data-choices":
            return onChoose ? (
              <div key={index} className="flex flex-wrap gap-2">
                {part.data.options.map((option) => (
                  <Button key={option} variant="secondary" onClick={() => onChoose(option)}>
                    {option}
                  </Button>
                ))}
              </div>
            ) : null;
          case "data-offline":
            return (
              <Link key={index} href="/explore" className={buttonClass("secondary")}>
                Open Explore
              </Link>
            );
          default:
            return null;
        }
        // biome-ignore-end lint/suspicious/noArrayIndexKey: blocks are only ever appended
      })}
      {live && message.parts.length === 0 && <Thinking />}
    </div>
  );
}

/** The user's own words. */
export function Said({ children }: { children: ReactNode }) {
  return (
    <div className="flex justify-end">
      <p className="wrap-anywhere max-w-[85%] whitespace-pre-wrap rounded-panel bg-leaf-100 px-4 py-2.5 text-leaf-950">
        <span className="sr-only">You: </span>
        {children}
      </p>
    </div>
  );
}

export function Thinking() {
  return (
    <p role="status" className="animate-pulse text-ink-soft motion-reduce:animate-none">
      Thinking
    </p>
  );
}
