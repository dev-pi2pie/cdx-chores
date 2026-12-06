import { getCliColors, getCliPalette } from "../colors";
import { paletteFromReading } from "../palette";
import { classifyLuminance } from "../terminal-theme/luminance";
import type { TerminalTheme, TerminalThemeReading } from "../terminal-theme/reading";
import type { CliRuntime } from "../types";

export interface TerminalBackground {
  /** Relative sRGB luminance at source precision, before rounding for display. */
  luminance: number;
  source: string;
  backgroundColor?: string;
}

const unavailableReason = "Background unavailable";

function resolveTerminalThemeReport(
  runtime: CliRuntime,
  evidence?: TerminalBackground | TerminalThemeReading,
) {
  const background =
    evidence && "luminance" in evidence && evidence.luminance >= 0 && evidence.luminance <= 1
      ? evidence
      : undefined;
  const reading = background
    ? { theme: classifyLuminance(background.luminance), source: background.source }
    : evidence && "theme" in evidence
      ? evidence
      : undefined;
  const initial = getCliPalette(runtime);
  return {
    theme: reading?.theme ?? ("unknown" as const),
    backgroundColor: background?.backgroundColor ?? null,
    source: reading?.source ?? null,
    reason: reading ? null : unavailableReason,
    palette: reading ? paletteFromReading(initial, reading) : initial,
  };
}

export function formatTerminalThemeReport(
  runtime: CliRuntime,
  json: boolean,
  evidence?: TerminalBackground | TerminalThemeReading,
): string {
  const report = resolveTerminalThemeReport(runtime, evidence);
  if (json) return JSON.stringify(report, null, 2);
  const colors = getCliColors(runtime, runtime.stdout);
  const width = report.backgroundColor ? 18 : 16;
  const formatRow = (label: string, value: string) => `${colors.bold(label.padEnd(width))}${value}`;
  const themeName = (theme: TerminalTheme) => (theme === "light" ? "Light" : "Dark");
  const rows = [
    formatRow(
      "Terminal theme",
      report.theme === "unknown" ? "Not reported" : `${themeName(report.theme)} (${report.source})`,
    ),
  ];
  if (report.reason) rows.push(formatRow("Detection", report.reason));
  if (report.backgroundColor) rows.push(formatRow("Background color", report.backgroundColor));
  const { origin } = report.palette;
  const paletteSource = origin === "explicit" || origin === "fallback" ? origin : "auto";
  rows.push(formatRow("Palette", `${themeName(report.palette.theme)} (${paletteSource})`));
  return rows.join("\n");
}
