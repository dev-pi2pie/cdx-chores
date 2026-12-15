import { printLine } from "../../actions/shared";
import { getCliColors } from "../../colors";
import { styleCliDiagnosticLabel } from "../../diagnostic-color";
import { safeTerminalText } from "../../terminal-text";
import { getDisplayWidth, padToDisplayWidth, wrapToDisplayWidth } from "../../text-display-width";
import type { CliRuntime } from "../../types";

export function configurationOutput(runtime: CliRuntime) {
  const stdout = runtime.stdout as NodeJS.WriteStream;
  const pc = getCliColors(runtime, stdout);
  const columns =
    stdout.isTTY && Number.isSafeInteger(stdout.columns) && stdout.columns > 0
      ? stdout.columns
      : Infinity;
  const plain = (text: string) => text;
  const error = (label: string) => styleCliDiagnosticLabel(runtime, stdout, "error", label);
  const fits = (text: string) => columns === Infinity || getDisplayWidth(text) <= columns;

  // Measure escaped text before styling. Keep a wide grapheme intact on tiny terminals.
  function write(text: string, style = plain, indent = "") {
    const prefix = indent.length + 2 <= columns ? indent : "";
    const rows = columns === Infinity ? [text] : wrapToDisplayWidth(text, columns - prefix.length);
    for (const row of rows) printLine(stdout, prefix + style(row));
  }

  function line(text = "") {
    write(safeTerminalText(text));
  }

  function heading(label: string, status = "", note = "") {
    const style = status.startsWith("invalid") || status === "blocked" ? error : plain;
    const gap = label.endsWith(":") ? " " : "  ";
    if (!status || !fits(label + gap + status)) {
      write(label, pc.bold);
      if (status) write(status, style, "  ");
    } else if (note && fits(label + gap + status + " " + note)) {
      printLine(stdout, pc.bold(label) + gap + style(status) + pc.dim(" " + note));
      return;
    } else {
      printLine(stdout, pc.bold(label) + gap + style(status));
    }
    if (note) write(note, pc.dim, "    ");
  }

  function diagnostic(code: string, detail: string) {
    const text = safeTerminalText(detail);
    if (fits("  " + code + "  " + text)) {
      printLine(stdout, "  " + error(code) + "  " + text);
      return;
    }
    write(code, error, "  ");
    write(text, plain, "    ");
  }

  function field(key: string, value: string, note = "", width = 12) {
    const label = "  " + (width ? padToDisplayWidth(key, width) : key + " ");
    const text = safeTerminalText(value);
    const suffix = note ? " " + note : "";
    const style = text === "inherited" && !note ? pc.dim : plain;
    if (fits(label + text + suffix)) {
      printLine(stdout, label + style(text) + (note ? pc.dim(suffix) : ""));
      return;
    }
    if (fits(label + text)) {
      printLine(stdout, label + style(text));
    } else {
      write(key, plain, "  ");
      write(text, style, "    ");
    }
    if (note) write(note, pc.dim, "    ");
  }

  return { line, heading, field, diagnostic };
}

export type ConfigurationOutput = ReturnType<typeof configurationOutput>;
