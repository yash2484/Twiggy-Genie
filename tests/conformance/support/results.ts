import { z } from "zod";
import { ERROR_CODES } from "@/contract/errors";
import { words } from "../oracle/oracle";

/** Pure readers of what a server sends back. Unit tested without a server. */

const toolErrorSchema = z.object({
  code: z.enum(ERROR_CODES),
  message: z.string().min(1),
  details: z.record(z.string(), z.unknown()).default({}),
});

export type ToolError = z.output<typeof toolErrorSchema>;

export function textOf(result: { content?: ReadonlyArray<{ type: string; text?: string }> }) {
  return (result.content ?? [])
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * `{code, message, details}` from a failed tool's text. The contract fixes the fields but not the
 * wrapping: the object may be the whole text, sit inside a sentence, or be under `error` as the
 * REST API sends it.
 */
export function readToolError(text: string): ToolError | null {
  const embedded = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  for (const candidate of [text, embedded]) {
    const value = parseJson(candidate) as { error?: unknown } | null | undefined;
    const parsed = toolErrorSchema.safeParse(value?.error ?? value);
    if (parsed.success) return parsed.data;
  }
  return null;
}

/**
 * The first run of `size` consecutive words of `planted` that appears in `output`, ignoring case
 * and punctuation. Catches a quoted or truncated injection, not only a verbatim one.
 */
export function leakedFragment(output: string, planted: string, size = 4): string | null {
  // JSON escapes would otherwise glue an "n" onto the word after a line break.
  const haystack = ` ${words(output.replace(/\\[nrt]/g, " ")).join(" ")} `;
  const needle = words(planted);
  for (let start = 0; start + size <= needle.length; start += 1) {
    const fragment = needle.slice(start, start + size).join(" ");
    if (haystack.includes(` ${fragment} `)) return fragment;
  }
  return null;
}
