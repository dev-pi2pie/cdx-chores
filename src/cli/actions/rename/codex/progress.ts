import type { CliRuntime } from "../../../types";
import { startDirectCodexProgress, type DirectCodexProgress } from "../../codex-progress";

export function startAnalyzerProgress(runtime: CliRuntime, label: string): DirectCodexProgress {
  return startDirectCodexProgress(runtime.stdout, label);
}
