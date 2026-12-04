export const CLI_COLOR_THEMES = ["auto", "light", "dark"] as const;

export type CliColorTheme = (typeof CLI_COLOR_THEMES)[number];
export type TerminalTheme = Exclude<CliColorTheme, "auto">;

export interface CliPalette {
  theme: TerminalTheme;
  origin: "explicit" | "detected" | "fallback";
}

export function parseCliColorTheme(value: string): CliColorTheme | undefined {
  return CLI_COLOR_THEMES.find((theme) => theme === value);
}

export function resolveCliPalette(
  choice: CliColorTheme = "auto",
  detected?: TerminalTheme,
): CliPalette {
  if (choice !== "auto") return { theme: choice, origin: "explicit" };
  if (detected) return { theme: detected, origin: "detected" };
  return { theme: "dark", origin: "fallback" };
}
