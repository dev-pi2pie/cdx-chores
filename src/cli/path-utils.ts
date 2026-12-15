import { relative, resolve } from "node:path";

import { safeTerminalText } from "./terminal-text";
import type { CliRuntime } from "./types";

export { defaultOutputPath } from "../utils/paths";

export function resolveFromCwd(runtime: CliRuntime, filePath: string): string {
  return resolve(runtime.cwd, filePath);
}

// Shell hints need the original characters to decide whether an argument is printable.
export function pathForCommand(runtime: CliRuntime, filePath: string): string {
  return runtime.displayPathStyle === "absolute"
    ? filePath
    : relative(runtime.cwd, filePath) || ".";
}

export function formatPathForDisplay(runtime: CliRuntime, filePath: string): string {
  return safeTerminalText(pathForCommand(runtime, filePath));
}
