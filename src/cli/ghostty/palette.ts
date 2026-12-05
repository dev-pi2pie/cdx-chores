import { isLocalGhostty, type TerminalTheme } from "../palette";
import type { CliRuntime } from "../types";
import { readFixedGhosttyTheme } from "./configuration";
import { ghosttyLaunch } from "./launch";

async function configuredTheme(binDir: string, platform: NodeJS.Platform, signal: AbortSignal) {
  const owner = await ghosttyLaunch(binDir, platform, signal);
  if (owner) return readFixedGhosttyTheme(owner.launch, owner.directories, platform, signal);
}

export async function applyGhosttyConfiguration(
  runtime: CliRuntime,
  read = configuredTheme,
): Promise<void> {
  const env = process.env;
  if (
    runtime.palette?.origin !== "fallback" ||
    !isLocalGhostty(env) ||
    !env.GHOSTTY_SURFACE_ID ||
    !env.GHOSTTY_BIN_DIR ||
    ![runtime.stdin, runtime.stdout, runtime.stderr].some(
      (stream) => "isTTY" in stream && stream.isTTY,
    )
  )
    return;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(undefined);
      }, 300);
    });
    const theme: TerminalTheme | undefined = await Promise.race([
      deadline,
      read(env.GHOSTTY_BIN_DIR, runtime.platform, controller.signal),
    ]);
    if (theme) runtime.palette = { theme, origin: "ghostty-configuration" };
  } catch {
    // An unreadable configuration or process table leaves the existing fallback in place.
  } finally {
    clearTimeout(timer);
  }
}
