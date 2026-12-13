// Bundle for Node. Input generation runs only in the parent process.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decodeStructuredData, parseStructuredData, type Format } from "../../src/structured-data";
import { workloads, type Workload } from "./workloads";

function sample(format: Format, baseline: boolean) {
  const bytes = readFileSync(0);
  const start = process.hrtime.bigint();
  const decoded = baseline ? undefined : decodeStructuredData(bytes);
  const middle = process.hrtime.bigint();
  const result = decoded?.ok ? parseStructuredData(decoded.text, format) : undefined;
  const end = process.hrtime.bigint();
  const peakKiB = process.resourceUsage().maxRSS;
  return {
    bytes: bytes.byteLength,
    decodeMs: Number(middle - start) / 1e6,
    parseMs: Number(end - middle) / 1e6,
    peakKiB,
    outcome: baseline
      ? "baseline"
      : result?.ok
        ? "ok"
        : result?.diagnostic.code === "limit"
          ? result.diagnostic.limit
          : "unexpected",
  };
}

function run(work: Workload, mode: "baseline" | "parse") {
  const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), mode, work.format], {
    input: work.text,
    encoding: "utf8",
  });
  if (child.error) throw child.error;
  assert.equal(child.status, 0, child.stderr);
  const row = JSON.parse(child.stdout) as ReturnType<typeof sample>;
  assert.equal(row.bytes, Buffer.byteLength(work.text));
  assert.equal(row.outcome, mode === "baseline" ? "baseline" : (work.limit ?? "ok"), work.name);
  return row;
}

function median(values: number[]) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

function measure(work: Workload) {
  const baseline: ReturnType<typeof sample>[] = [],
    parsed: ReturnType<typeof sample>[] = [];
  for (let i = 0; i < 5; i++) {
    baseline.push(run(work, "baseline"));
    parsed.push(run(work, "parse"));
  }
  const peak = (rows: typeof parsed) => Math.max(...rows.map((row) => row.peakKiB)) / 1024;
  return {
    name: work.name,
    bytes: parsed[0]!.bytes,
    outcome: parsed[0]!.outcome,
    decodeMs: median(parsed.map((row) => row.decodeMs)),
    parseMs: median(parsed.map((row) => row.parseMs)),
    baselineMiB: peak(baseline),
    peakMiB: peak(parsed),
  };
}

const mode = process.argv[2];
if (mode === "baseline" || mode === "parse") {
  console.log(JSON.stringify(sample(process.argv[3] as Format, mode === "baseline")));
} else {
  console.log(
    JSON.stringify({
      node: process.version,
      repetitions: 5,
      results: Array.from(workloads(), measure),
    }),
  );
}
