import { Option, type Command } from "commander";
import { actionDoctor } from "../actions";
import { showDoctorConfiguration } from "../actions/doctor-config";
import type { CliRuntime } from "../types";

export function registerDoctorCommand(
  program: Command,
  runtime: CliRuntime,
  actionDoctorImpl = actionDoctor,
) {
  const doctor = program
    .command("doctor")
    .enablePositionalOptions()
    .description("Check tool availability and current feature capabilities")
    .option("--json", "Output machine-readable JSON", false)
    .addOption(new Option("--details", "Output detailed human-readable evidence").conflicts("json"))
    .addOption(
      new Option("--terminal-theme", "Show the terminal theme, source and palette").conflicts(
        "details",
      ),
    )
    .action(async (options: { details?: boolean; json?: boolean; terminalTheme?: boolean }) => {
      await actionDoctorImpl(runtime, { ...options, details: Boolean(options.details) });
    });

  doctor
    .command("config")
    .description("Inspect configuration sources, preferences and issues without running workflows")
    .helpOption("--help", "Display help for configuration inspection")
    .option("--json", "Output one JSON configuration report")
    .addHelpText(
      "after",
      "\nCompare preferences with and without automatic User and Project files\n" +
        "  cdx-chores doctor config --config benchmark.toml\n" +
        "  cdx-chores doctor config --no-auto-config --config benchmark.toml\n" +
        "  cdx-chores doctor config --no-config\n\n" +
        "The workload includes file settings and defaults. Benchmark flags apply only to codex-bench.",
    )
    .action(async (options: { json?: boolean }) => {
      if (!options.json) await runtime.preparePalette?.(runtime.stdout);
      process.exitCode = showDoctorConfiguration(runtime, options.json);
    });
}
