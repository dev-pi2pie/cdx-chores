import type { BenchmarkWorkloadOptions } from "../../adapters/codex/benchmark/types";
import { CliError } from "../errors";
import { isRunCount } from "./values";

type SelectionSize = { cases: number } | { models: number; speeds: number };

// Count occurrences before allocating pairs, prompts or trials. Missing axes count as one.
export function countWorkload(selection: SelectionSize, runs: number) {
  if (!isRunCount(runs)) return;
  let pairs: number;
  if ("cases" in selection) {
    pairs = selection.cases;
  } else {
    if (!isRunCount(selection.models) || !isRunCount(selection.speeds)) return;
    pairs = selection.models * selection.speeds;
  }
  if (!isRunCount(pairs)) return;
  const measured = pairs * runs;
  if (!isRunCount(measured)) return;
  const warmups = pairs;
  const total = measured + warmups;
  if (!isRunCount(total)) return;
  return { pairs, warmups, measured, total };
}

export function checkedBenchmarkCounts(workload: BenchmarkWorkloadOptions) {
  const selection = workload.cases
    ? { cases: workload.cases.length }
    : { models: workload.models.length || 1, speeds: workload.speeds.length || 1 };
  const counts = countWorkload(selection, workload.runs);
  if (!counts) {
    throw new CliError("Unsafe benchmark workload. Reduce the comparison or runs.", {
      exitCode: 2,
      code: "INVALID_CONFIGURATION",
    });
  }
  return counts;
}
