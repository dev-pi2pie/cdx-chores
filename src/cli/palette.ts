import { CLI_COLOR_THEMES } from "../configuration-schema.mjs";
import type { TerminalTheme, TerminalThemeReading } from "./terminal-theme/reading";

export { CLI_COLOR_THEMES };

export type CliColorTheme = (typeof CLI_COLOR_THEMES)[number];

export interface CliPalette {
  theme: TerminalTheme;
  origin: "explicit" | "detected" | NonNullable<TerminalThemeReading["paletteOrigin"]> | "fallback";
}

export function paletteFromReading(palette: CliPalette, reading: TerminalThemeReading): CliPalette {
  if (palette.origin === "explicit" || (palette.origin === "detected" && reading.paletteOrigin))
    return palette;
  return { theme: reading.theme, origin: reading.paletteOrigin ?? "detected" };
}

export function parseCliColorTheme(value: string): CliColorTheme | undefined {
  const choice = value.toLowerCase();
  return CLI_COLOR_THEMES.find((theme) => theme === choice);
}

export function resolveCliPalette(
  choice: CliColorTheme = "auto",
  detected?: TerminalTheme,
  launchHint?: TerminalTheme,
): CliPalette {
  if (choice !== "auto") return { theme: choice, origin: "explicit" };
  if (detected) return { theme: detected, origin: "detected" };
  if (launchHint) return { theme: launchHint, origin: "ghostty-launch-hint" };
  return { theme: "dark", origin: "fallback" };
}
