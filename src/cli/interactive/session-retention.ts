import type { CodexExecutionOptions } from "../../utils/codex-execution";
import { writeSessionRetention } from "../session-retention";
import type { CliRuntime } from "../types";

export function showInteractiveRetention(runtime: CliRuntime, execution?: CodexExecutionOptions) {
  const source =
    runtime.configuration?.sections.interactive.effective?.["session-retention"]?.source;
  const mode = execution?.sessionRetention;
  writeSessionRetention(runtime, runtime.stderr, mode, source ?? (mode ? "cli" : "default"));
}

/** Revisions, retries and repeated consent prompts belong to the same helper selection. */
export function createRetentionNotice(runtime: CliRuntime, execution?: CodexExecutionOptions) {
  let shown = false;
  return () => {
    if (shown) return;
    showInteractiveRetention(runtime, execution);
    shown = true;
  };
}
