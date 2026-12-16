export type TerminalTheme = "light" | "dark";

export interface TerminalThemeReading {
  theme: TerminalTheme;
  source: string;
  paletteOrigin?: "ghostty-launch-hint" | "ghostty-configuration" | "iterm2-profile";
}
