import type { Command } from "commander";
import { loadConfiguration } from "../configuration/loader";
import type { FileMode } from "../configuration/paths";
import {
  blockingIssue,
  commandSection,
  resolveConfiguration,
  type CliOverrides,
} from "../configuration/resolution";
import { supports } from "../configuration/schema";
import { describeIssue } from "../configuration/diagnostic";
import { CliError } from "../errors";
import { styleCliDiagnosticLabel } from "../diagnostic-color";
import { resolveCliPalette, type CliColorTheme } from "../palette";
import { ghosttyLaunchHint } from "../terminal-theme/ghostty/hint";
import type { TerminalTheme } from "../terminal-theme/reading";
import type { CliRuntime } from "../types";

function commandPath(command: Command) {
  const parts = [];
  for (let current = command; current.parent; current = current.parent)
    parts.unshift(current.name());
  return parts.join(" ");
}

function explicitPreferences(command: Command, path: string, theme?: CliColorTheme) {
  const overrides: CliOverrides = theme ? { cli: { "color-theme": theme } } : {};
  const section = commandSection(path);
  if (section !== "cli") {
    const values = Object.create(null);
    for (const option of command.options) {
      const key = option.long?.slice(2);
      if (!key || !supports(section, key)) continue;
      const name = option.attributeName();
      if (command.getOptionValueSource(name) === "cli") values[key] = command.getOptionValue(name);
    }
    overrides[section] = values;
  }
  return overrides;
}

export function setPalette(runtime: CliRuntime, choice: CliColorTheme, detected?: TerminalTheme) {
  runtime.colorTheme = choice;
  runtime.palette = resolveCliPalette(choice, detected, ghosttyLaunchHint(process.env));
}

export async function prepareConfiguration(
  runtime: CliRuntime,
  command: Command,
  files: FileMode,
  theme?: CliColorTheme,
  detected?: TerminalTheme,
) {
  const path = commandPath(command);
  const doctor = path === "doctor" || path === "doctor config";
  const load = await loadConfiguration(
    { ...files, cwd: runtime.cwd, platform: runtime.platform },
    { inspectShadowed: doctor || path === "interactive" },
  );
  const snapshot = resolveConfiguration(load, explicitPreferences(command, path, theme));
  runtime.configuration = snapshot;
  const choice = snapshot.sections.cli.effective?.["color-theme"]?.value;
  if (choice === "auto" || choice === "light" || choice === "dark")
    setPalette(runtime, choice, detected);
  if (doctor) return;
  const issue = blockingIssue(snapshot, path);
  if (!issue) return;

  await runtime.preparePalette?.(runtime.stderr);
  const label = styleCliDiagnosticLabel(runtime, runtime.stderr, "error", "error:");
  throw new CliError(
    label +
      " Configuration · " +
      describeIssue(issue) +
      ". Run `cdx-chores doctor config` for details.",
    {
      exitCode: 2,
      code: "INVALID_CONFIGURATION",
    },
  );
}
