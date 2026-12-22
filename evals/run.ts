import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { intents } from "../tests/conformance/oracle/dataset";
import { judge } from "./judge";
import { play } from "./play";
import { type Price, type Result, toMarkdown } from "./report";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: process.env.EVAL_URL ?? "http://localhost:3000" },
    /** Comma separated intent ids. All 40 by default. */
    only: { type: "string" },
    parallel: { type: "string", default: "3" },
    /** US dollars per million tokens: input, output, cache read, cache write. E.g. "2,10,0.1,2.5". */
    price: { type: "string" },
    name: { type: "string", default: "latest" },
  },
});

const wanted = args.only?.split(",").map(Number);
const queue = intents.filter(({ id }) => !wanted || wanted.includes(id));
const results: Result[] = [];

async function worker(): Promise<void> {
  for (let intent = queue.shift(); intent; intent = queue.shift()) {
    const transcript = await play(args.url, intent);
    const verdict = judge(intent, transcript);
    results.push({ intent: { id: intent.id, text: intent.text }, verdict, transcript });
    const why = [...verdict.violations, ...verdict.misses].join("; ");
    console.log(`${verdict.success ? "pass" : "FAIL"}  #${intent.id}  ${intent.text}  ${why}`);
  }
}

await Promise.all(Array.from({ length: Number(args.parallel) }, worker));
results.sort((a, b) => a.intent.id - b.intent.id);

const [input = 0, output = 0, cacheRead = input, cacheWrite = input] =
  args.price?.split(",").map(Number) ?? [];
const price: Price | null = args.price ? { input, output, cacheRead, cacheWrite } : null;
const report = toMarkdown(results, price);
await mkdir("evals/results", { recursive: true });
await writeFile(`evals/results/${args.name}.md`, report);
await writeFile(`evals/results/${args.name}.json`, `${JSON.stringify(results, null, 1)}\n`);
console.log(`\n${report}`);
