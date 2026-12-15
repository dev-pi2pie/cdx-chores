import { Command, CommanderError, Option } from "commander";

import { getCliColors, getCliPalette, resolveCliColorEnabled } from "./cli/colors";
import { registerCliCommands } from "./cli/commands";
import { collectTerminalTheme } from "./cli/terminal-theme/collect";
import { toCliError } from "./cli/errors";
import { prepareConfiguration, setPalette } from "./cli/program/configuration";
import { CLI_COLOR_THEMES, paletteFromReading } from "./cli/palette";
import { normalizeCliArgv } from "./cli/program/argv";
import { configureCliProgramOutput } from "./cli/program/output";
import { getFormattedVersionLabel } from "./cli/program/version";
import type { CliRuntime, RunCliOptions } from "./cli/types";

function createRuntime(options: RunCliOptions): CliRuntime {
  return {
    cwd: options.cwd ?? process.cwd(),
    colorEnabled: options.colorEnabled ?? true,
    now: options.now ?? (() => new Date()),
    platform: options.platform ?? process.platform,
    stdout: options.stdout ?? process.stdout,
    stderr: options.stderr ?? process.stderr,
    stdin: options.stdin ?? process.stdin,
    displayPathStyle: options.displayPathStyle ?? "relative",
  };
}

export async function runCli(
  argv: string[] = process.argv,
  runtime: RunCliOptions = {},
): Promise<void> {
  const cliRuntime = createRuntime(runtime);
  try {
    await runProgram(argv, cliRuntime, runtime);
  } catch (error) {
    const cliError = toCliError(error);
    cliRuntime.stderr.write(`${cliError.message}\n`);
    process.exitCode = cliError.exitCode;
  }
}

async function runProgram(argv: string[], cliRuntime: CliRuntime, runtime: RunCliOptions) {
  const program = new Command().exitOverride();
  const { stdout, stderr } = cliRuntime;
  let collected = false;
  async function preparePalette(...streams: NodeJS.WritableStream[]) {
    if (collected || cliRuntime.colorTheme !== "auto") return;
    if (!streams.some((stream) => getCliColors(cliRuntime, stream).isColorSupported)) return;
    collected = true;
    const evidence = await collectTerminalTheme(cliRuntime, { stylingOnly: true });
    if (evidence) cliRuntime.palette = paletteFromReading(getCliPalette(cliRuntime), evidence);
  }
  const flushDiagnostic = configureCliProgramOutput(program, cliRuntime, () =>
    preparePalette(stderr),
  );
  cliRuntime.preparePalette = preparePalette;
  program
    .name("cdx-chores")
    .description("CLI chores toolkit for file/media/document workflow helpers")
    .addHelpText(
      "after",
      "\nRun 'cdx-chores doctor config' to inspect file selection and effective settings.",
    )
    .showHelpAfterError()
    .option("--absolute, --abs", "Show absolute paths in CLI output", false)
    .option("--no-color", "Disable ANSI colors", false)
    .option("--config <path>", "Load only this TOML, JSONC or JSON configuration file")
    .option("--no-auto-config", "Skip automatic User and Project configuration files")
    .option("--no-config", "Disable all configuration files")
    .addOption(
      new Option("--color-theme <theme>", "Select the terminal color palette")
        .choices(CLI_COLOR_THEMES)
        .default("auto"),
    )
    .option("-v, --version", "Show version information");
  program.on("option:version", () => {
    throw new CommanderError(0, "commander.version", "version");
  });
  registerCliCommands(program, cliRuntime);
  try {
    const normalized = normalizeCliArgv(argv, program);
    // Parser diagnostics and version output are available without loading files.
    setPalette(cliRuntime, normalized.colorTheme ?? "auto", runtime.terminalTheme);
    cliRuntime.colorEnabled &&= resolveCliColorEnabled({ noColorFlag: normalized.noColor });
    if (normalized.displayPathStyle && runtime.displayPathStyle === undefined)
      cliRuntime.displayPathStyle = normalized.displayPathStyle;
    if (normalized.themeError) program.error(`error: ${normalized.themeError}`);

    const opensMenu = normalized.argv.length <= 2;
    if (opensMenu && !cliRuntime.stdin.isTTY) {
      stderr.write(
        "No arguments provided and interactive mode requires a TTY. Use --help for commands.\n",
      );
      process.exitCode = 2;
      return;
    }

    program.hook("preAction", (_root, command) =>
      prepareConfiguration(
        cliRuntime,
        command,
        // Until discovery supports combined selections, keep loading the named file alone.
        normalized.files.mode === "combined"
          ? { mode: "explicit", path: normalized.files.path }
          : normalized.files,
        normalized.colorTheme,
        runtime.terminalTheme,
      ),
    );
    if (opensMenu) await program.parseAsync(["interactive"], { from: "user" });
    else await program.parseAsync(normalized.argv);
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    if (error.code === "commander.version") {
      await preparePalette(stdout);
      stdout.write(`${getFormattedVersionLabel(cliRuntime)}\n`);
    } else {
      await flushDiagnostic();
      if (error.exitCode) process.exitCode = error.exitCode;
    }
  }
}
