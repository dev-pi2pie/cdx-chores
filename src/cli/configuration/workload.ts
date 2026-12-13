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
