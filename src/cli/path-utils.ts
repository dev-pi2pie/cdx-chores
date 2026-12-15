import { relative, resolve } from "node:path";

import { safeTerminalText } from "./terminal-text";
import type { CliRuntime } from "./types";

export { defaultOutputPath } from "../utils/paths";

export function resolveFromCwd(runtime: CliRuntime, filePath: string): string {
  return resolve(runtime.cwd, filePath);
}

function displayPath(runtime: CliRuntime, filePath: string): string {
  return runtime.displayPathStyle === "absolute"
    ? filePath
    : relative(runtime.cwd, filePath) || ".";
}

// Keep original characters for the shell hint's printability check. A relative
// path beginning with a dash must remain a filename after option parsing.
export function pathForCommand(runtime: CliRuntime, filePath: string): string {
  const path = displayPath(runtime, filePath);
  return path.startsWith("-") ? `./${path}` : path;
}

export function formatPathForDisplay(runtime: CliRuntime, filePath: string): string {
  return safeTerminalText(displayPath(runtime, filePath));
}
