import { randomUUID } from "node:crypto";
import type { InferUIMessageChunk } from "ai";
import type { GenieData, GenieMessage, StepData, TicketUpdate } from "@/contract/chat";

export type GenieChunk = InferUIMessageChunk<GenieMessage>;

/** Sends a reply to the browser as it is written, and keeps the copy that gets stored. */
export class ReplyWriter {
  readonly parts: GenieMessage["parts"] = [];
  /** The same reply as the model should remember it, with dish ids in place of names. */
  modelText = "";
  #openText: { id: string; part: { type: "text"; text: string } } | null = null;

  constructor(private readonly write: (chunk: GenieChunk) => void) {}

  /** `forModel` differs from `shown` only where a dish id was swapped for its name. */
  text(shown: string, forModel = shown): void {
    this.modelText += forModel;
    if (shown === "") return;
    if (!this.#openText) {
      this.#openText = { id: randomUUID(), part: { type: "text", text: "" } };
      this.parts.push(this.#openText.part);
      this.write({ type: "text-start", id: this.#openText.id });
    }
    this.#openText.part.text += shown;
    this.write({ type: "text-delta", id: this.#openText.id, delta: shown });
  }

  endText(): void {
    if (!this.#openText) return;
    this.write({ type: "text-end", id: this.#openText.id });
    this.#openText = null;
    this.modelText += "\n";
  }

  /** A whole sentence from the host, in a paragraph of its own. */
  say(line: string, forModel = line): void {
    this.endText();
    this.text(line, forModel);
    this.endText();
  }

  data<K extends "dishes" | "order" | "choices" | "offline">(name: K, data: GenieData[K]): void {
    this.endText();
    const part = { type: `data-${name}`, id: randomUUID(), data } as GenieMessage["parts"][number];
    this.parts.push(part);
    this.write(part as GenieChunk);
  }

  /** Shows a tool call at once, then updates the same line when the result is in. */
  step(start: Pick<StepData, "tool" | "label">): (end: Partial<StepData>) => void {
    this.endText();
    const startedAt = performance.now();
    const part = {
      type: "data-step" as const,
      id: randomUUID(),
      data: { ...start, status: "running", outcome: null, code: null, ms: null } as StepData,
    };
    this.parts.push(part);
    // Copies, because the stream may read a chunk after the stored part has moved on.
    this.write({ ...part });
    return (end) => {
      part.data = { ...part.data, ...end, ms: Math.round(performance.now() - startedAt) };
      this.write({ ...part });
    };
  }

  /** Live state for the ticket. Never stored: a quote carries a confirmation id. */
  ticket(update: TicketUpdate): void {
    this.write({ type: "data-ticket", data: update, transient: true });
  }
}
