import { getCliColors, getCliPalette } from "../colors";
import { resolveCliPalette, type TerminalTheme } from "../palette";
import type { CliRuntime } from "../types";

export interface TerminalBackground {
  /** Relative sRGB luminance at source precision, before rounding for display. */
  luminance: number;
  source: string;
  backgroundColor?: string;
}

const luminanceCutoff = Math.sqrt(0.0525) - 0.05;
const unavailableReason =
  "No usable background source for this session. Set a palette with --color-theme.";

function classifyLuminance(luminance: number): TerminalTheme {
  return luminance >= luminanceCutoff ? "light" : "dark";
}

export function formatTerminalThemeReport(
  runtime: CliRuntime,
  json: boolean,
  measurement?: TerminalBackground,
): string {
  const background =
    measurement && measurement.luminance >= 0 && measurement.luminance <= 1
      ? measurement
      : undefined;
  const theme = background && classifyLuminance(background.luminance);
  const palette = theme ? resolveCliPalette(runtime.colorTheme, theme) : getCliPalette(runtime);
  if (json) {
    return JSON.stringify(
      {
        theme: theme ?? "unknown",
        backgroundColor: background?.backgroundColor ?? null,
        source: background?.source ?? null,
        reason: background ? null : unavailableReason,
        palette,
      },
      null,
      2,
    );
  }

  const colors = getCliColors(runtime, runtime.stdout);
  const formatRow = (label: string, value: string) => `${colors.bold(label.padEnd(29))}${value}`;
  const themeName = (theme: TerminalTheme) => (theme === "light" ? "Light" : "Dark");
  const rows = [
    formatRow("Terminal theme", theme ? themeName(theme) : "Unknown"),
    background ? formatRow("Source", background.source) : formatRow("Detection", unavailableReason),
  ];
  if (background?.backgroundColor)
    rows.push(formatRow("Background color", background.backgroundColor));
  rows.push(
    formatRow("Palette for this invocation", `${themeName(palette.theme)} (${palette.origin})`),
  );
  return rows.join("\n");
}
