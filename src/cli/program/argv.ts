import type { Command } from "commander";
import { resolveCliColorEnabled } from "../colors";
import type { FileMode } from "../configuration/paths";
import { CliError } from "../errors";
import { parseCliColorTheme, type CliColorTheme } from "../palette";
import type { CliRuntime } from "../types";

interface NormalizedCliArgv {
  argv: string[];
  colorEnabled: boolean;
  colorTheme?: CliColorTheme;
  files: FileMode;
  themeError?: string;
  displayPathStyle: CliRuntime["displayPathStyle"];
}

function usage(message: string): never {
  throw new CliError(message, { exitCode: 2, code: "INVALID_INPUT" });
}

const doctorUsage = "Usage: cdx-chores [global options] doctor config [--json] [--help]";

function isConfigPath(arg: string) {
  return arg === "--config" || arg.startsWith("--config=");
}

export function normalizeCliArgv(argv: string[], program: Command): NormalizedCliArgv {
  const normalized = argv.slice(0, 2);
  let displayPathStyle: CliRuntime["displayPathStyle"] = "relative";
  let noColorFlag = false;
  let colorTheme: CliColorTheme | undefined;
  let files: FileMode = { mode: "automatic" };
  let themeError: string | undefined;
  let command = program;
  // Commander consumes ancestor options before dispatching to the leaf.
  const options = [...program.options];

  const args = argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === undefined) break;
    if (arg === "--") {
      // Commander can dispatch subcommands even from the positional tail.
      if (command === program && args[index + 1] === "doctor" && args[index + 2] === "config")
        usage(doctorUsage);
      normalized.push(...args.slice(index));
      break;
    }
    if (command === program && arg === "doctor") {
      // Check placement before global normalization can remove a misplaced flag.
      const tail = args.slice(index + 1);
      const target = tail.indexOf("config");
      if (target >= 0) {
        if (
          target !== 0 ||
          tail.slice(1).some((token) => token !== "--json" && token !== "--help")
        ) {
          usage(doctorUsage);
        }
        // Both root and parent must stop parsing at their child for --json to reach config.
        program.enablePositionalOptions();
        normalized.push(arg, ...tail);
        break;
      }
    }
    if (isConfigPath(arg) || arg === "--no-config") {
      // Commander maps both flags to the same attribute, so check occurrences here.
      if (arg === "--no-config") {
        if (files.mode === "explicit") usage("--config and --no-config cannot be used together.");
        files = { mode: "disabled" };
        continue;
      }
      if (files.mode === "disabled") usage("--config and --no-config cannot be used together.");
      if (files.mode === "explicit") usage("--config may only be specified once.");
      const path = arg === "--config" ? args[++index] : arg.slice("--config=".length);
      if (!path || (arg === "--config" && path.startsWith("-"))) usage("--config requires a path.");
      files = { mode: "explicit", path };
      continue;
    }
    if (arg === "--color-theme" || arg.startsWith("--color-theme=")) {
      const value = arg === "--color-theme" ? args[index + 1] : arg.slice("--color-theme=".length);
      if (value === undefined || (arg === "--color-theme" && value.startsWith("-"))) {
        themeError ??= "option '--color-theme <theme>' argument missing";
        continue;
      }
      const choice = parseCliColorTheme(value);
      if (choice) {
        colorTheme = choice;
      } else {
        themeError ??= `option '--color-theme <theme>' argument '${value}' is invalid. Allowed choices are auto, light, dark.`;
      }
      if (arg === "--color-theme") index += 1;
      continue;
    }
    if (arg === "--absolute" || arg === "--abs") {
      displayPathStyle = "absolute";
      continue;
    }

    if (arg === "--no-color") {
      noColorFlag = true;
      continue;
    }

    if (arg === "-V") {
      normalized.push("-v");
      continue;
    }

    const option = options.find((candidate) => candidate.long === arg || candidate.short === arg);
    const value = args[index + 1];
    if (option?.required && value !== undefined) {
      // Bind flag-shaped data to its option before the root parser can consume it.
      if (
        option.long &&
        (isConfigPath(value) ||
          value === "--no-config" ||
          value === "--color-theme" ||
          value.startsWith("--color-theme="))
      ) {
        normalized.push(`${option.long}=${value}`);
        index += 1;
        continue;
      }
      if (!value.startsWith("-")) {
        normalized.push(arg, value);
        index += 1;
        continue;
      }
    }
    const child = command.commands.find(
      (next) => next.name() === arg || next.aliases().includes(arg),
    );
    if (child) {
      command = child;
      options.push(...child.options);
    }
    normalized.push(arg);
  }

  return {
    argv: normalized,
    colorEnabled: resolveCliColorEnabled({ noColorFlag }),
    colorTheme,
    files,
    themeError,
    displayPathStyle,
  };
}
