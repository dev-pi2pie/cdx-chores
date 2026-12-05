import { getCliColors, getCliPalette } from "../colors";
import { resolveCliPalette, type TerminalTheme } from "../palette";
import type { CliRuntime } from "../types";

export interface TerminalBackground {
  /** Relative sRGB luminance at source precision, before rounding for display. */
  luminance: number;
  source: string;
  backgroundColor?: string;
}

export interface DeclaredTerminalTheme {
  theme: TerminalTheme;
  source: string;
}

const luminanceCutoff = Math.sqrt(0.0525) - 0.05;
const unavailableReason = "Background unavailable";

function classifyLuminance(luminance: number): TerminalTheme {
  return luminance >= luminanceCutoff ? "light" : "dark";
}

function resolveTerminalThemeReport(
  runtime: CliRuntime,
  evidence?: TerminalBackground | DeclaredTerminalTheme,
) {
  const background =
    evidence && "luminance" in evidence && evidence.luminance >= 0 && evidence.luminance <= 1
      ? evidence
      : undefined;
  const declaration =
    evidence && !("luminance" in evidence) && "theme" in evidence ? evidence : undefined;
  const theme = declaration?.theme ?? (background && classifyLuminance(background.luminance));
  const palette = theme ? resolveCliPalette(runtime.colorTheme, theme) : getCliPalette(runtime);
  return {
    theme: theme ?? ("unknown" as const),
    backgroundColor: background?.backgroundColor ?? null,
    source: declaration?.source ?? background?.source ?? null,
    reason: theme ? null : unavailableReason,
    palette,
  };
}

export function formatTerminalThemeReport(
  runtime: CliRuntime,
  json: boolean,
  evidence?: TerminalBackground | DeclaredTerminalTheme,
): string {
  const report = resolveTerminalThemeReport(runtime, evidence);
  if (json) return JSON.stringify(report, null, 2);
  const colors = getCliColors(runtime, runtime.stdout);
  const formatRow = (label: string, value: string) => `${colors.bold(label.padEnd(29))}${value}`;
  const themeName = (theme: TerminalTheme) => (theme === "light" ? "Light" : "Dark");
  const rows = [
    formatRow("Terminal theme", report.theme === "unknown" ? "Unknown" : themeName(report.theme)),
    report.reason === null
      ? formatRow("Source", report.source!)
      : formatRow("Detection", report.reason),
  ];
  if (report.backgroundColor) rows.push(formatRow("Background color", report.backgroundColor));
  const { origin } = report.palette;
  const paletteSource = origin === "ghostty-launch-hint" ? "Ghostty launch hint" : origin;
  rows.push(
    formatRow(
      "Palette for this invocation",
      `${themeName(report.palette.theme)} (${paletteSource})`,
    ),
  );
  return rows.join("\n");
}
