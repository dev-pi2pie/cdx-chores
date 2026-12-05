export const CLI_COLOR_THEMES = ["auto", "light", "dark"] as const;

export type CliColorTheme = (typeof CLI_COLOR_THEMES)[number];
export type TerminalTheme = Exclude<CliColorTheme, "auto">;

export interface CliPalette {
  theme: TerminalTheme;
  origin:
    | "explicit"
    | "detected"
    | "ghostty-launch-hint"
    | "ghostty-configuration"
    | "iterm2-profile"
    | "fallback";
}

export interface TerminalThemeReading {
  theme: TerminalTheme;
  source: string;
  paletteOrigin?: Exclude<CliPalette["origin"], "explicit" | "detected" | "fallback">;
}

export function paletteFromReading(palette: CliPalette, reading: TerminalThemeReading): CliPalette {
  if (palette.origin === "explicit" || (palette.origin === "detected" && reading.paletteOrigin))
    return palette;
  return { theme: reading.theme, origin: reading.paletteOrigin ?? "detected" };
}

export function parseCliColorTheme(value: string): CliColorTheme | undefined {
  return CLI_COLOR_THEMES.find((theme) => theme === value);
}

export function isLocalGhostty(env: NodeJS.ProcessEnv): boolean {
  return (
    env.TERM_PROGRAM === "ghostty" && !env.TMUX && !env.STY && !env.SSH_CONNECTION && !env.SSH_TTY
  );
}

export function ghosttyLaunchHint(env: NodeJS.ProcessEnv): TerminalTheme | undefined {
  if (!isLocalGhostty(env)) return;
  const hint = env.CDX_CHORES_GHOSTTY_LAUNCH_HINT;
  return hint === "light" || hint === "dark" ? hint : undefined;
}

export function classifyLuminance(luminance: number): TerminalTheme {
  return luminance >= Math.sqrt(0.0525) - 0.05 ? "light" : "dark";
}

export function classifySrgb(red: number, green: number, blue: number): TerminalTheme {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return classifyLuminance(0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue));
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
