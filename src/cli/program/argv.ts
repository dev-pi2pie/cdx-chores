import type { Command } from "commander";
import { comparisonKeys } from "../../configuration-schema.mjs";
import type { FileMode } from "../configuration/paths";
import type { ComparisonOffsets } from "../configuration/schema";
import { CliError } from "../errors";
import { parseCliColorTheme, type CliColorTheme } from "../palette";

export interface ConfigurationFlags {
  files: FileMode;
  noColor?: true;
  colorTheme?: CliColorTheme;
  displayPathStyle?: "absolute";
  comparisonOffsets?: ComparisonOffsets;
}

interface NormalizedCliArgv extends ConfigurationFlags {
  argv: string[];
  // Insertion point in the normalized argv, including the two process arguments.
  configArgvIndex?: number;
  themeError?: string;
}

// Commander parses the values. Count only complete options before the insertion point,
// skipping required arguments even when they look like another comparison flag.
function comparisonOffsets(argv: string[], end: number, command: Command) {
  const offsets: ComparisonOffsets = {};
  for (let i = 3; i < end; i++) {
    const token = argv[i]!;
    const equals = token.indexOf("=");
    const flag = equals === -1 ? token : token.slice(0, equals);
    const option = command.options.find((entry) => entry.long === flag || entry.short === flag);
    if (!option?.required) continue;
    if (equals === -1) i++;
    const key = comparisonKeys.find((k) => option.long === "--" + k);
    if (key) offsets[key] = (offsets[key] ?? 0) + 1;
  }
  return offsets;
}

function usage(message: string): never {
  throw new CliError(message, { exitCode: 2, code: "INVALID_INPUT" });
}

const doctorUsage = "Usage: cdx-chores [global options] doctor config [--json] [--help]";

function validateDoctorConfig(program: Command, argv: string[]) {
  // Only local options remain. In particular, --json must follow the config subcommand.
  if (argv[2] !== "doctor" || !argv.includes("config", 3)) return;
  if (argv[3] !== "config" || argv.slice(4).some((arg) => arg !== "--json" && arg !== "--help"))
    usage(doctorUsage);
  // Both root and parent must stop parsing at their child for --json to reach config.
  program.enablePositionalOptions();
}

function isConfigPath(arg: string) {
  return arg === "--config" || arg.startsWith("--config=");
}

function resolveFiles(seen: ReadonlySet<string>, path?: string): FileMode {
  const disabled = seen.has("--no-config");
  const skip = seen.has("--no-auto-config");
  if (path === undefined) return { mode: disabled || skip ? "disabled" : "automatic" };
  if (disabled) usage("--config and --no-config cannot be used together.");
  return { mode: skip ? "explicit" : "combined", path };
}

export function normalizeCliArgv(argv: string[], program: Command): NormalizedCliArgv {
  const normalized = argv.slice(0, 2);
  const seen = new Set<string>();
  function record(flag: string) {
    if (seen.has(flag)) usage(`${flag} may only be specified once.`);
    seen.add(flag);
  }
  let colorTheme: CliColorTheme | undefined;
  let configPath: string | undefined;
  let configArgvIndex: number | undefined;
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
    if (arg === "--no-config" || arg === "--no-auto-config") {
      record(arg);
      continue;
    }
    if (isConfigPath(arg)) {
      record("--config");
      configArgvIndex = normalized.length;
      configPath = arg === "--config" ? args[++index] : arg.slice("--config=".length);
      if (!configPath || (arg === "--config" && configPath.startsWith("-")))
        usage("--config requires a path.");
      continue;
    }
    if (arg === "--color-theme" || arg.startsWith("--color-theme=")) {
      record("--color-theme");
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
      record("--absolute");
      continue;
    }

    if (arg === "--no-color") {
      record(arg);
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
          value === "--no-auto-config" ||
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

  validateDoctorConfig(program, normalized);
  return {
    argv: normalized,
    noColor: seen.has("--no-color") ? true : undefined,
    colorTheme,
    files: resolveFiles(seen, configPath),
    configArgvIndex,
    comparisonOffsets:
      command.name() === "codex-bench" && configArgvIndex !== undefined
        ? comparisonOffsets(normalized, configArgvIndex, command)
        : undefined,
    themeError,
    displayPathStyle: seen.has("--absolute") ? "absolute" : undefined,
  };
}
