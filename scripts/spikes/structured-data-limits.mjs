import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkLimits } from "./structured-data-limits/checks.mjs";
import { workloads } from "./structured-data-limits/workloads.mjs";
import { withBundle } from "./structured-data-limits/workspace.mjs";

const childPath = fileURLToPath(new URL("./structured-data-limits/sample.mjs", import.meta.url));
const repetitions = 5;
function run(bundle, work, mode) {
  const child = spawnSync(process.execPath, [childPath, bundle, mode, work.format], {
    input: work.text,
    encoding: "utf8",
    timeout: 30000,
    killSignal: "SIGKILL",
  });
  if (child.error) throw child.error;
  assert.equal(child.status, 0, child.stderr);
  const row = JSON.parse(child.stdout);
  assert.equal(row.bytes, Buffer.byteLength(work.text));
  if (work.endLine && mode === "parse") {
    assert.equal(row.bytes, 1048576);
    assert.deepEqual(row.endPosition, { line: work.endLine, column: 1 });
  }
  assert.equal(row.outcome, mode === "baseline" ? "baseline" : (work.limit ?? "ok"), work.name);
  return row;
}

function median(values) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

async function measure(bundle, work, signal) {
  const baseline = [],
    parsed = [];
  for (let i = 0; i < repetitions; i++) {
    await setImmediate();
    signal.throwIfAborted();
    baseline.push(run(bundle, work, "baseline"));
    parsed.push(run(bundle, work, "parse"));
  }
  const peak = (rows) => Math.max(...rows.map((row) => row.peakKiB)) / 1024;
  return {
    name: work.name,
    bytes: parsed[0].bytes,
    outcome: parsed[0].outcome,
    decodeMs: median(parsed.map((row) => row.decodeMs)),
    parseMs: median(parsed.map((row) => row.parseMs)),
    baselineMiB: peak(baseline),
    peakMiB: peak(parsed),
    lookupMs: median(parsed.map((row) => row.lookupMs)),
    lookupPeakMiB: Math.max(...parsed.map((row) => row.lookupPeakKiB)) / 1024,
  };
}

const args = process.argv.slice(2);
const usage = "Usage: node scripts/spikes/structured-data-limits.mjs [--keep-results]";
if (args.length === 1 && args[0] === "--help") {
  console.log(
    usage +
      "\nBuild a temporary parser, check full limits and measure fresh Node processes.\n--keep-results retains only summary.json in the ignored playground.",
  );
} else if (args.length > 1 || (args.length === 1 && args[0] !== "--keep-results")) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const controller = new AbortController();
  for (const name of ["SIGTERM", "SIGINT"])
    process.on(name, () => controller.abort(new Error("Cancelled by " + name)));
  const report = await withBundle(args.includes("--keep-results"), async (bundle) => {
    checkLimits(await import(pathToFileURL(bundle).href));
    const results = [];
    for (const work of workloads()) results.push(await measure(bundle, work, controller.signal));
    await setImmediate();
    controller.signal.throwIfAborted();
    return { node: process.version, limits: "passed", repetitions, results };
  });
  console.log(JSON.stringify(report));
}
