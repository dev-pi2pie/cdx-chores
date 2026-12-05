import { fork } from "node:child_process";
import { isLocalGhostty, type TerminalTheme } from "../palette";
import type { CliRuntime } from "../types";

// Both published module formats use the same ESM helper.
const asset = import.meta.url.endsWith(".ts") ? "./lookup.ts" : "../esm/ghostty-lookup.mjs";
function configuredTheme(
  binDir: string,
  platform: NodeJS.Platform,
  signal: AbortSignal,
): Promise<TerminalTheme | undefined> {
  if (platform !== process.platform || (platform !== "darwin" && platform !== "linux"))
    return Promise.resolve(undefined);
  signal.throwIfAborted();
  return new Promise((resolve) => {
    const child = fork(new URL(asset, import.meta.url), [binDir], {
      execArgv: [],
      env: {},
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    child.unref();
    const finish = (value?: unknown) => {
      signal.removeEventListener("abort", stop);
      if (child.connected) child.disconnect();
      resolve(value === "light" || value === "dark" ? value : undefined);
    };
    const stop = () => {
      child.kill("SIGKILL");
      finish();
    };
    signal.addEventListener("abort", stop, { once: true });
    child.once("error", () => finish());
    child.once("exit", () => finish());
    child.once("message", finish);
  });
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
