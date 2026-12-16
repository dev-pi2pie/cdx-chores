import type { DiscoverFontsResult } from "../../fonts";
import { styleCliDiagnosticLabel } from "../diagnostic-color";
import { getCliColors } from "../colors";
import type { CliRuntime } from "../types";
import { printLine } from "./shared";

export function printFontDebugAttempts(runtime: CliRuntime, discovery: DiscoverFontsResult): void {
  if (!discovery.attempts) {
    return;
  }

  const pc = getCliColors(runtime, runtime.stdout);
  printLine(runtime.stdout, "");
  printLine(runtime.stdout, pc.bold("Debug:"));
  for (const attempt of discovery.attempts) {
    printLine(
      runtime.stdout,
      `- ${attempt.adapter}: ${attempt.status} in ${attempt.durationMs}ms (${attempt.message})`,
    );
  }
}

export function fontDiscoveryInfo(discovery: DiscoverFontsResult): string[] {
  if (discovery.selectionReason === "macos-auto-fontconfig") {
    return [
      "using fontconfig because fc-list is available. Use --discovery native to force macOS system_profiler.",
    ];
  }
  if (discovery.selectionReason === "macos-auto-native-fallback") {
    return ["fontconfig was unavailable, so macOS native discovery was used."];
  }
  return [];
}

export async function printDiscoveryWarnings(
  runtime: CliRuntime,
  warnings: string[],
): Promise<void> {
  if (!warnings.length) return;
  await runtime.preparePalette?.(runtime.stderr);
  for (const warning of warnings) {
    printLine(
      runtime.stderr,
      `${styleCliDiagnosticLabel(runtime, runtime.stderr, "warning", "Warning:")} ${warning}`,
    );
  }
}
