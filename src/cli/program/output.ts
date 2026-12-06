import type { Command } from "commander";

import { styleCliDiagnosticLabel } from "../diagnostic-color";
import type { CliRuntime } from "../types";

const COMMANDER_ERROR_LABEL = "error:";

export function styleCommanderErrorOutput(runtime: CliRuntime, value: string): string {
  if (!value.startsWith(COMMANDER_ERROR_LABEL)) {
    return value;
  }

  const label = styleCliDiagnosticLabel(runtime, runtime.stderr, "error", COMMANDER_ERROR_LABEL);
  return `${label}${value.slice(COMMANDER_ERROR_LABEL.length)}`;
}

export function configureCliProgramOutput(
  program: Command,
  runtime: CliRuntime,
  prepareDiagnostic?: () => Promise<void>,
) {
  // Commander emits the diagnostic and its help synchronously before exiting.
  // Keep them together until the diagnostic palette is ready.
  const pending: string[] = [];
  program.configureOutput({
    writeOut: (value) => runtime.stdout.write(value),
    writeErr: (value) => {
      if (pending.length) pending.push(value);
      else runtime.stderr.write(value);
    },
    outputError: (value, write) => {
      if (prepareDiagnostic && value.startsWith(COMMANDER_ERROR_LABEL)) pending.push(value);
      else write(styleCommanderErrorOutput(runtime, value));
    },
  });
  return async () => {
    if (!pending.length) return;
    await prepareDiagnostic?.();
    const [diagnostic, ...help] = pending;
    runtime.stderr.write(styleCommanderErrorOutput(runtime, diagnostic!) + help.join(""));
  };
}
