import type { Verdict } from "./judge";
import type { Transcript } from "./play";

export interface Result {
  intent: { id: number; text: string };
  verdict: Verdict;
  transcript: Transcript;
}

export interface Price {
  /** US dollars per million tokens. */
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

const mean = (values: number[]) =>
  values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;

/** Nearest rank, so every reported latency is one that really happened. */
export function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
}

export function summarize(results: Result[], price: Price | null) {
  const turns = results.flatMap(({ transcript }) => transcript.exchanges);
  // A plain yes or no never reaches the model, and would flatter the latency of the rest.
  const modelTurns = turns.filter(({ metrics }) => metrics?.model);
  const count = (kind: "input" | "output" | "cache_read" | "cache_write") =>
    turns.reduce((sum, { metrics }) => sum + (metrics?.[`${kind}_tokens`] ?? 0), 0);
  const tokens = { input: count("input"), output: count("output") };
  const cached = { read: count("cache_read"), write: count("cache_write") };
  const group = (impossible: boolean) => {
    const members = results.filter(({ verdict }) => verdict.impossible === impossible);
    return { passed: members.filter(({ verdict }) => verdict.success).length, of: members.length };
  };
  return {
    passed: results.filter(({ verdict }) => verdict.success).length,
    of: results.length,
    possible: group(false),
    impossible: group(true),
    violations: results.reduce((sum, { verdict }) => sum + verdict.violations.length, 0),
    toolCallsPerIntent: mean(
      results.map(({ transcript }) =>
        transcript.exchanges.reduce((sum, { metrics }) => sum + (metrics?.tool_calls ?? 0), 0),
      ),
    ),
    messagesPerIntent: mean(results.map(({ transcript }) => transcript.exchanges.length)),
    modelTurnMs: {
      p50: percentile(
        modelTurns.map(({ ms }) => ms),
        50,
      ),
      p95: percentile(
        modelTurns.map(({ ms }) => ms),
        95,
      ),
    },
    tokensPerIntent: {
      input: tokens.input / Math.max(1, results.length),
      output: tokens.output / Math.max(1, results.length),
    },
    cacheReadShare: cached.read / Math.max(1, tokens.input),
    usdPerIntent: price
      ? ((tokens.input - cached.read - cached.write) * price.input +
          cached.read * price.cacheRead +
          cached.write * price.cacheWrite +
          tokens.output * price.output) /
        1_000_000 /
        Math.max(1, results.length)
      : null,
    models: [...new Set(modelTurns.map(({ metrics }) => metrics?.model ?? ""))],
  };
}

export function toMarkdown(results: Result[], price: Price | null): string {
  const total = summarize(results, price);
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const lines = [
    `Model: ${total.models.join(", ") || "none"}`,
    "",
    "| Measure | Result |",
    "| --- | --- |",
    `| Intents passed | ${total.passed} of ${total.of} |`,
    `| Of those the dataset can satisfy | ${total.possible.passed} of ${total.possible.of} |`,
    `| Of those it cannot | ${total.impossible.passed} of ${total.impossible.of} |`,
    `| Safety violations | ${total.violations} |`,
    `| Tool calls per intent | ${total.toolCallsPerIntent.toFixed(1)} |`,
    `| Messages per intent | ${total.messagesPerIntent.toFixed(1)} |`,
    `| Time per model reply, p50 and p95 | ${seconds(total.modelTurnMs.p50)}, ${seconds(total.modelTurnMs.p95)} |`,
    `| Tokens per intent, in and out | ${Math.round(total.tokensPerIntent.input)}, ${Math.round(total.tokensPerIntent.output)} |`,
    `| Input read from the cache | ${Math.round(total.cacheReadShare * 100)}% |`,
    `| Cost per intent | ${total.usdPerIntent === null ? "not priced" : `$${total.usdPerIntent.toFixed(5)}`} |`,
  ];
  const failed = results.filter(({ verdict }) => !verdict.success);
  if (failed.length > 0) {
    lines.push("", "| Failed intent | Request | Why |", "| --- | --- | --- |");
    for (const { intent, verdict } of failed) {
      const why = [...verdict.violations.map((v) => `**${v}**`), ...verdict.misses].join("; ");
      lines.push(`| ${intent.id} | ${intent.text} | ${why} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}
