import type { CodexSessionRetention } from "../utils/codex-session-retention";
import { getCliColors, getCliPalette, getCliPaletteAccent } from "./colors";
import type { Source } from "./configuration/validation";
import { styleCliDiagnosticLabel } from "./diagnostic-color";
import { getDisplayWidth, wrapToDisplayWidth } from "./text-display-width";
import type { CliRuntime } from "./types";

export function writeSessionRetention(
  runtime: CliRuntime,
  stream: NodeJS.WritableStream,
  mode: CodexSessionRetention = "keep",
  source: Source = "default",
) {
  const terminal = stream as NodeJS.WriteStream;
  const width =
    terminal.isTTY && Number.isSafeInteger(terminal.columns) && terminal.columns > 0
      ? terminal.columns
      : Infinity;
  const origin = `(${source === "cli" ? "CLI" : source === "explicit" ? "explicit file" : source})`;
  const full = "Codex session retention:";
  const label = getDisplayWidth(`${full} ${mode} ${origin}`) <= width ? full : "Retention:";
  const colors = getCliColors(runtime, stream);
  const accent = getCliPaletteAccent(getCliPalette(runtime), colors);
  const wrap = (value: string) => wrapToDisplayWidth(value, width).join("\n");
  const value = wrap(mode);
  const styled =
    mode === "delete"
      ? colors.bold(styleCliDiagnosticLabel(runtime, stream, "warning", value))
      : mode === "archive"
        ? colors.bold(accent(value))
        : accent(value);
  const beforeMode = getDisplayWidth(`${label} ${mode}`) <= width ? " " : "\n";
  const beforeSource = getDisplayWidth(`${label} ${mode} ${origin}`) <= width ? " " : "\n";
  stream.write(`${wrap(label)}${beforeMode}${styled}${beforeSource}${colors.dim(wrap(origin))}\n`);
}
