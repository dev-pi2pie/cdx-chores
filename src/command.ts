import { Command, CommanderError, Option } from "commander";

import { resolveCliColorEnabled } from "./cli/colors";
import { registerCliCommands } from "./cli/commands";
import { toCliError } from "./cli/errors";
import { runInteractiveMode } from "./cli/interactive";
import { CLI_COLOR_THEMES, parseCliColorTheme, resolveCliPalette } from "./cli/palette";
import type { CliColorTheme, CliPalette } from "./cli/palette";
import { configureCliProgramOutput } from "./cli/program/output";
import { getFormattedVersionLabel } from "./cli/program/version";
import type { CliRuntime, RunCliOptions } from "./cli/types";

interface NormalizedCliArgv {
  argv: string[];
  colorEnabled: boolean;
  colorTheme: CliColorTheme;
  themeError?: string;
  displayPathStyle: CliRuntime["displayPathStyle"];
}

function createRuntime(options: RunCliOptions): CliRuntime {
  let palette: CliPalette | undefined;
  return {
    cwd: options.cwd ?? process.cwd(),
    colorEnabled: options.colorEnabled ?? true,
    get palette() {
      return (palette ??= resolveCliPalette(this.colorTheme, options.terminalTheme));
    },
    now: options.now ?? (() => new Date()),
    platform: options.platform ?? process.platform,
    stdout: options.stdout ?? process.stdout,
    stderr: options.stderr ?? process.stderr,
    stdin: options.stdin ?? process.stdin,
    displayPathStyle: options.displayPathStyle ?? "relative",
  };
}

function normalizeCliArgv(argv: string[], program: Command): NormalizedCliArgv {
  const normalized = argv.slice(0, 2);
  let displayPathStyle: CliRuntime["displayPathStyle"] = "relative";
  let noColorFlag = false;
  let colorTheme: CliColorTheme = "auto";
  let themeError: string | undefined;
  let command = program;

  const args = argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === undefined) break;
    if (arg === "--") {
      normalized.push(...args.slice(index));
      break;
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

    const option = command.options.find(
      (candidate) => candidate.required && (candidate.long === arg || candidate.short === arg),
    );
    const value = args[index + 1];
    if (option && value !== undefined) {
      // Protect the new flag as data. Existing global flags keep their original precedence.
      if (option.long && (value === "--color-theme" || value.startsWith("--color-theme="))) {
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
    command =
      command.commands.find((child) => child.name() === arg || child.aliases().includes(arg)) ??
      command;
    normalized.push(arg);
  }

  return {
    argv: normalized,
    colorEnabled: resolveCliColorEnabled({ noColorFlag }),
    colorTheme,
    themeError,
    displayPathStyle,
  };
}

export async function runCli(
  argv: string[] = process.argv,
  runtime: RunCliOptions = {},
): Promise<void> {
  const cliRuntime = createRuntime(runtime);
  const program = new Command();
  configureCliProgramOutput(program, cliRuntime);
  program
    .name("cdx-chores")
    .description("CLI chores toolkit for file/media/document workflow helpers")
    .showHelpAfterError()
    .option("--absolute, --abs", "Show absolute paths in CLI output", false)
    .option("--no-color", "Disable ANSI colors", false)
    .addOption(
      new Option("--color-theme <theme>", "Select the terminal color palette")
        .choices(CLI_COLOR_THEMES)
        .default("auto"),
    )
    .option("-v, --version", "Show version information");
  program.on("option:version", () => {
    const label = getFormattedVersionLabel(cliRuntime);
    cliRuntime.stdout.write(`${label}\n`);
    throw new CommanderError(0, "commander.version", label);
  });

  registerCliCommands(program, cliRuntime);
  const normalized = normalizeCliArgv(argv, program);
  cliRuntime.colorTheme = normalized.colorTheme;
  cliRuntime.colorEnabled = normalized.colorEnabled && (runtime.colorEnabled ?? true);
  cliRuntime.displayPathStyle = runtime.displayPathStyle ?? normalized.displayPathStyle;

  const opensMenu = normalized.argv.length <= 2 && !normalized.themeError;
  if (opensMenu && !cliRuntime.stdin.isTTY) {
    cliRuntime.stderr.write(
      "No arguments provided and interactive mode requires a TTY. Use --help for commands.\n",
    );
    process.exitCode = 2;
    return;
  }

  try {
    if (normalized.themeError) program.error(`error: ${normalized.themeError}`);
    if (opensMenu) await runInteractiveMode(cliRuntime);
    else await program.parseAsync(normalized.argv);
  } catch (error) {
    if (error instanceof CommanderError && error.code === "commander.version") return;
    const cliError = toCliError(error);
    cliRuntime.stderr.write(`${cliError.message}\n`);
    process.exitCode = cliError.exitCode;
  }
}
