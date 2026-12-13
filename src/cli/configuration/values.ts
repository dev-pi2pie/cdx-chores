import type { BenchmarkCase } from "../../adapters/codex/benchmark/types";
import {
  resolveCodexSelectors,
  resolveCodexSpeed,
  type CodexExecutionOptions,
} from "../../utils/codex-execution";

// Normalize public choices before handing them to the strict execution validators.
// Resolve a single supplied field so omissions never introduce helper defaults.
export function parseExecutionValue<K extends keyof CodexExecutionOptions>(
  field: K,
  value: string,
) {
  const input = field === "model" || field === "provider" ? value : value.toLowerCase();
  return resolveCodexSelectors({ [field]: input })[field]!;
}

export function parseBenchmarkCase(value: string): BenchmarkCase {
  const separator = value.lastIndexOf("=");
  const model = separator < 0 ? "" : value.slice(0, separator).trim();
  if (!model) throw new TypeError("Use MODEL=SPEED with a nonempty model.");

  const speed = value.slice(separator + 1).toLowerCase();
  try {
    return { model, requestedSpeed: speed === "inherit" ? null : resolveCodexSpeed(speed) };
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new TypeError("SPEED must be standard, fast, ultrafast, or inherit.");
  }
}

export function isRunCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
