import { printLine } from "../../actions/shared";
import { getCliColors } from "../../colors";
import { safeTerminalText } from "../../terminal-text";
import type { CliRuntime } from "../../types";

export function configurationOutput(runtime: CliRuntime) {
  const pc = getCliColors(runtime, runtime.stdout);
  const line = (text = "") => printLine(runtime.stdout, safeTerminalText(text));
  function heading(label: string, status = "") {
    printLine(runtime.stdout, pc.bold(label) + (status ? "  " + status : ""));
  }
  function field(key: string, value: string, note = "", width = 12) {
    line("  " + key.padEnd(width) + value + (note ? " " + note : ""));
  }
  return { line, heading, field };
}

export type ConfigurationOutput = ReturnType<typeof configurationOutput>;
