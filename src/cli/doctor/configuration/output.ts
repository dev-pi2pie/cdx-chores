import { printLine } from "../../actions/shared";
import { getCliColors } from "../../colors";
import { styleCliDiagnosticLabel } from "../../diagnostic-color";
import { safeTerminalText } from "../../terminal-text";
import { getDisplayWidth, wrapToDisplayWidth } from "../../text-display-width";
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

  function pair(
    label: string,
    text: string,
    note: string,
    indent: string,
    gap: string,
    labelStyle: typeof plain,
    valueStyle: typeof plain,
  ) {
    // Give up alignment padding before moving a note or splitting the field.
    const prefix = indent + label;
    const suffix = note ? " " + note : "";
    const inline = fits(prefix + " " + text + suffix);
    const tail = text + (inline ? suffix : "");
    if (inline || fits(prefix + " " + text)) {
      const spacing = fits(prefix + gap + tail) ? gap : " ";
      printLine(
        stdout,
        indent +
          labelStyle(label) +
          spacing +
          valueStyle(text) +
          (inline && note ? pc.dim(suffix) : ""),
      );
    } else {
      write(label, labelStyle, indent);
      write(text, valueStyle, indent + "  ");
    }
    if (note && !inline) write(note, pc.dim, "    ");
  }

  function heading(label: string, status = "", note = "") {
    if (!status) return write(label, pc.bold);
    const style = status.startsWith("invalid") || status === "blocked" ? error : plain;
    pair(label, status, note, "", label.endsWith(":") ? " " : "  ", pc.bold, style);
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
    const text = safeTerminalText(value);
    const style = text === "inherited" && !note ? pc.dim : plain;
    const gap = " ".repeat(Math.max(1, width - getDisplayWidth(key)));
    pair(key, text, note, "  ", gap, plain, style);
  }

  return { line, heading, field, diagnostic };
}

export type ConfigurationOutput = ReturnType<typeof configurationOutput>;
