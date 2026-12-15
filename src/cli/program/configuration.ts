import type { Command } from "commander";
import { loadConfiguration } from "../configuration/loader";
import {
  blockingIssue,
  resolveConfiguration,
  type CliOverrides,
} from "../configuration/resolution";
import { supports, type Section } from "../configuration/schema";
import { describeIssue } from "../configuration/diagnostic";
import { CliError } from "../errors";
import { styleCliDiagnosticLabel } from "../diagnostic-color";
import { resolveCliPalette, type CliColorTheme } from "../palette";
import { ghosttyLaunchHint } from "../terminal-theme/ghostty/hint";
import type { TerminalTheme } from "../terminal-theme/reading";
import type { CliRuntime, RunCliOptions } from "../types";
import type { ConfigurationFlags } from "./argv";

function commandPath(command: Command) {
  const parts = [];
  for (let current = command; current.parent; current = current.parent)
    parts.unshift(current.name());
  return parts.join(" ");
}

function* preferenceOptions(command: Command, section: Section) {
  for (const option of command.options) {
    const key = option.long?.slice(2);
    if (key && supports(section, key)) yield { key, name: option.attributeName() };
  }
}

function commandSection(command: Command, path: string): Section | undefined {
  if (path === "interactive" || path === "codex-bench") return path;
  // Use local option registration so aliases follow their helper and parent commands stay out.
  return command.options.some((option) => option.long === "--codex-model") ? "cli" : undefined;
}

function explicitPreferences(
  command: Command,
  section: Section | undefined,
  flags: ConfigurationFlags,
) {
  const overrides: CliOverrides = {
    cli: {
      ...(flags.colorTheme && { "color-theme": flags.colorTheme }),
      ...(flags.noColor && { "no-color": true }),
      ...(flags.displayPathStyle && { "path-style": flags.displayPathStyle }),
    },
  };
  if (section) {
    const values = Object.assign(Object.create(null), overrides[section]);
    for (const { key, name } of preferenceOptions(command, section)) {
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
  flags: ConfigurationFlags,
  options: Pick<RunCliOptions, "terminalTheme" | "displayPathStyle"> = {},
) {
  const { files, comparisonOffsets } = flags;
  const path = commandPath(command);
  const doctor = path === "doctor" || path === "doctor config";
  const load = await loadConfiguration(
    { ...files, cwd: runtime.cwd, platform: runtime.platform },
    { inspectShadowed: doctor || path === "interactive" },
  );
  const section = commandSection(command, path);
  const snapshot = resolveConfiguration(
    load,
    explicitPreferences(command, section, flags),
    comparisonOffsets,
  );
  runtime.configuration = snapshot;
  const display = snapshot.sections.cli.effective;
  const choice = display?.["color-theme"]?.value;
  if (choice === "auto" || choice === "light" || choice === "dark")
    setPalette(runtime, choice, options.terminalTheme);
  // A preference may suppress styling, but cannot enable a disabled runtime or stream.
  if (display?.["no-color"]?.value === true) runtime.colorEnabled = false;
  const style = display?.["path-style"]?.value;
  if (options.displayPathStyle === undefined && (style === "absolute" || style === "relative"))
    runtime.displayPathStyle = style;
  if (doctor) return;
  const issue = blockingIssue(snapshot, section);
  if (!issue) {
    // Apply file settings and composed lists after parsing, without changing CLI-only consent.
    if (section) {
      const effective = snapshot.sections[section].effective;
      for (const { key, name } of preferenceOptions(command, section)) {
        const entry = effective?.[key];
        if (entry?.sourceSection || entry?.source === "combined")
          command.setOptionValueWithSource(name, entry.value, "config");
      }
    }
    return;
  }

  await runtime.preparePalette?.(runtime.stderr);
  const label = styleCliDiagnosticLabel(runtime, runtime.stderr, "error", "error:");
  let selectors = "";
  if ("path" in files) {
    selectors = " with the same `--config` file";
    if (files.mode === "explicit") selectors += " and `--no-auto-config`";
  }
  // Doctor inspects files alone and cannot reproduce an invocation-only failure.
  const invocation = issue.contributors?.some(({ source }) => source === "cli");
  const guidance = invocation
    ? issue.code === "conflict"
      ? ". Choose either cases or a model/speed matrix across the Preset and CLI."
      : "."
    : ". Run `cdx-chores doctor config`" + selectors + " for details.";
  throw new CliError(
    label +
      " Configuration · " +
      describeIssue(issue) +
      (issue.code === "workload" ? ". Reduce the comparison or runs" : "") +
      guidance,
    {
      exitCode: 2,
      code: "INVALID_CONFIGURATION",
    },
  );
}
