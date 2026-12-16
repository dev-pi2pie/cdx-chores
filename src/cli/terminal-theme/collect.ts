import type { CliRuntime } from "../types";
import { ghosttyLaunchHint } from "./ghostty/hint";
import { readGhosttyConfiguration } from "./ghostty/reader";
import type { TerminalThemeReading } from "./reading";
import { readRexTheme } from "./rex/reader";

export async function collectTerminalTheme(
  runtime: CliRuntime,
  options: { stylingOnly?: boolean } = {},
): Promise<TerminalThemeReading | undefined> {
  const live = await readRexTheme(runtime);
  if (live) return live;
  if (options.stylingOnly && runtime.palette?.origin === "detected") return;
  if (runtime.platform === "darwin" && process.env.TERM_PROGRAM === "iTerm.app") {
    const { readItermProfile } = await import("./iterm2-profile");
    const theme = await readItermProfile(runtime);
    if (theme) return { theme, source: "iTerm2 profile", paletteOrigin: "iterm2-profile" };
    return;
  }
  const hint = ghosttyLaunchHint(process.env);
  if (hint)
    return { theme: hint, source: "Ghostty launch hint", paletteOrigin: "ghostty-launch-hint" };
  const theme = await readGhosttyConfiguration(runtime);
  if (theme) return { theme, source: "Ghostty config", paletteOrigin: "ghostty-configuration" };
}
