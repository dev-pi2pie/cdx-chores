import { createColors } from "picocolors";

import { resolveCliPalette } from "./palette";
import type { CliRuntime } from "./types";

export function isNoColorEnvSet(env: NodeJS.ProcessEnv = process.env): boolean {
  return Object.prototype.hasOwnProperty.call(env, "NO_COLOR");
}

export function resolveCliColorEnabled(
  options: {
    env?: NodeJS.ProcessEnv;
    noColorFlag?: boolean;
  } = {},
): boolean {
  if (options.noColorFlag) {
    return false;
  }
  return !isNoColorEnvSet(options.env);
}

export function getCliColors(
  runtime: Pick<CliRuntime, "colorEnabled">,
  targetStream: NodeJS.WritableStream,
) {
  const stream = targetStream as NodeJS.WritableStream & { isTTY?: boolean };
  return createColors(runtime.colorEnabled && Boolean(stream.isTTY));
}

export function getProcessColors(enabled = resolveCliColorEnabled()) {
  return createColors(enabled && Boolean(process.stdout.isTTY));
}

export function getCliPalette(runtime: Pick<CliRuntime, "palette" | "colorTheme">) {
  return runtime.palette ?? resolveCliPalette(runtime.colorTheme);
}

export function getCliPaletteAccent(
  palette: ReturnType<typeof getCliPalette>,
  colors: ReturnType<typeof getCliColors>,
): (text: string) => string {
  if (palette.origin === "fallback") return (text) => text;
  return palette.theme === "light" ? colors.black : colors.cyan;
}
