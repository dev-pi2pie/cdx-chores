import { CliError } from "../errors";
import { readGhosttyConfiguration } from "../ghostty/palette";
import { ghosttyLaunchHint, type TerminalThemeReading } from "../palette";
import type { CliRuntime } from "../types";
import { rexBlockEndpoint } from "./rex/endpoint";
import { belongsToRexBlock, invocationTerminal } from "./rex/identity";

async function readRexTheme(runtime: CliRuntime): Promise<TerminalThemeReading | undefined> {
  const endpoint = rexBlockEndpoint(process.env, runtime.platform);
  if (!endpoint) return;
  const interrupt = new AbortController();
  const cancel = () =>
    interrupt.abort(
      new CliError("Operation cancelled.", { code: "PROCESS_CANCELLED", exitCode: 130 }),
    );
  const signal = AbortSignal.any([interrupt.signal, AbortSignal.timeout(1300)]);
  process.once("SIGINT", cancel);
  try {
    const device = invocationTerminal(runtime);
    if (!device) return;
    const { readRexBlockScheme } = await import("./rex/reader");
    const theme = await readRexBlockScheme(endpoint, signal, (processes) =>
      belongsToRexBlock(device, runtime.platform, processes, signal),
    );
    if (theme) return { theme, source: "Rex block" };
  } catch {
    interrupt.signal.throwIfAborted();
  } finally {
    process.off("SIGINT", cancel);
  }
}

export async function collectTerminalTheme(
  runtime: CliRuntime,
  options: { stylingOnly?: boolean } = {},
): Promise<TerminalThemeReading | undefined> {
  const live = await readRexTheme(runtime);
  if (live) return live;
  if (options.stylingOnly && runtime.palette?.origin === "detected") return;
  if (runtime.platform === "darwin" && process.env.TERM_PROGRAM === "iTerm.app") {
    const { readItermProfile } = await import("./iterm-profile");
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
