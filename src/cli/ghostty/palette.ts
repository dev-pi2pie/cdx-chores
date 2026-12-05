import { isLocalGhostty } from "../palette";
import type { CliRuntime } from "../types";
import { readFixedGhosttyTheme } from "./configuration";
import { ghosttyLaunch } from "./launch";

export async function applyGhosttyConfiguration(runtime: CliRuntime): Promise<void> {
  const env = process.env;
  if (
    runtime.palette?.origin !== "fallback" ||
    !isLocalGhostty(env) ||
    !env.GHOSTTY_SURFACE_ID ||
    !env.GHOSTTY_BIN_DIR ||
    !runtime.stdin.isTTY
  )
    return;
  const signal = AbortSignal.timeout(300);
  try {
    const launch = await ghosttyLaunch(env.GHOSTTY_BIN_DIR, runtime.platform, signal);
    if (!launch) return;
    const theme = await readFixedGhosttyTheme(launch, env, runtime.platform, signal);
    if (theme && !signal.aborted) runtime.palette = { theme, origin: "ghostty-configuration" };
  } catch {
    // An unreadable configuration or process table leaves the existing fallback in place.
  }
}
