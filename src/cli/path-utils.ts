import { relative, resolve } from "node:path";

import { safeTerminalText } from "./terminal-text";
import type { CliRuntime } from "./types";

export { defaultOutputPath } from "../utils/paths";

export function resolveFromCwd(runtime: CliRuntime, filePath: string): string {
  return resolve(runtime.cwd, filePath);
}

export function formatPathForDisplay(runtime: CliRuntime, filePath: string): string {
  if (runtime.displayPathStyle === "absolute") {
    return safeTerminalText(filePath);
  }

  const relativePath = relative(runtime.cwd, filePath);
  return safeTerminalText(relativePath || ".");
}
