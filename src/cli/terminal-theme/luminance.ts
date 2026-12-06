import type { TerminalTheme } from "./reading";

export function classifyLuminance(luminance: number): TerminalTheme {
  return luminance >= Math.sqrt(0.0525) - 0.05 ? "light" : "dark";
}

export function classifySrgb(red: number, green: number, blue: number): TerminalTheme {
  const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return classifyLuminance(0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue));
}
