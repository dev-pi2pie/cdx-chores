import { printLine } from "../actions/shared";
import { getCliColors, getCliPalette, getCliPaletteAccent } from "../colors";
import { createReflowingTerminalBlock } from "../tui/reflowing-block";
import { startWaitingIndicator } from "../tui/waiting-indicator";
import type { CliRuntime } from "../types";

interface InteractiveAnalyzerStatus {
  start(message: string): void;
  update(message: string): void;
  wait<T>(message: string, request: () => Promise<T>): Promise<T>;
  stop(): void;
}

function normalizePreparationMessage(message: string): string {
  if (message.includes("Sampling filenames")) return "sampling";
  if (message.includes("Grouping filename patterns")) return "grouping";
  return message;
}

export function createInteractiveAnalyzerStatus(
  runtime: Pick<CliRuntime, "stdout" | "colorEnabled" | "palette" | "colorTheme">,
  options: {
    logWhenRedirected?: boolean;
    startIndicator?: typeof startWaitingIndicator;
  } = {},
): InteractiveAnalyzerStatus {
  const terminal = runtime.stdout as NodeJS.WriteStream;

  if (!terminal.isTTY) {
    function log(message: string) {
      if (options.logWhenRedirected !== false) printLine(terminal, message);
    }
    return {
      start: log,
      update: log,
      async wait(message, request) {
        log(message);
        return await request();
      },
      stop() {},
    };
  }

  const preparation = createReflowingTerminalBlock(terminal);
  const colors = getCliColors(runtime, terminal);
  const accent = getCliPaletteAccent(getCliPalette(runtime), colors);
  const startIndicator = options.startIndicator ?? startWaitingIndicator;

  function prepare(message: string) {
    const label = normalizePreparationMessage(message);
    const line = ` Codex Thinking... ${label} `;
    const styled = ` ${colors.dim("Codex")} ${colors.white("Thinking...")} ${colors.dim(label)} `;
    preparation.render([line], colors.bgBlack(styled));
  }

  return {
    start: prepare,
    update: prepare,
    async wait(message, request) {
      preparation.clear();
      const indicator = startIndicator(terminal, message, { accent });
      try {
        return await request();
      } finally {
        indicator.stop();
      }
    },
    stop: preparation.clear,
  };
}
