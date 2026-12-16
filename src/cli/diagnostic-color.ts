import { getCliColors, getCliPalette, getCliPaletteAccent } from "./colors";
import type { CliRuntime } from "./types";

export type CliDiagnosticPresentationRole = "error" | "notice" | "warning";

export function styleCliDiagnosticLabel(
  runtime: Pick<CliRuntime, "colorEnabled" | "palette" | "colorTheme">,
  targetStream: NodeJS.WritableStream,
  role: CliDiagnosticPresentationRole,
  label: string,
): string {
  const colors = getCliColors(runtime, targetStream);
  const palette = getCliPalette(runtime);

  switch (role) {
    case "error":
      return colors.bold(
        palette.origin === "fallback"
          ? label
          : palette.theme === "light"
            ? colors.black(label)
            : colors.whiteBright(label),
      );
    case "notice":
      return getCliPaletteAccent(palette, colors)(label);
    case "warning":
      return colors.underline(
        palette.origin === "fallback"
          ? label
          : palette.theme === "light"
            ? colors.black(label)
            : colors.yellow(label),
      );
    default:
      return label;
  }
}
