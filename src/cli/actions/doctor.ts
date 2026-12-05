import type { DependencyCommandRunner } from "../deps";
import { collectTerminalTheme } from "../doctor/collect-terminal-theme";
import { applyGhosttyConfiguration } from "../ghostty/palette";
import { inspectDoctor, type DoctorInspectorOverrides } from "../doctor/inspect";
import { serializeDoctorJson } from "../doctor/json";
import { renderCompactDoctorReport, renderDetailedDoctorReport } from "../doctor/render";
import { buildDoctorReport } from "../doctor/report";
import { formatTerminalThemeReport, type TerminalBackground } from "../doctor/terminal-theme";
import { projectDoctorWorkflows } from "../doctor/workflow";
import type { CliRuntime } from "../types";
import { printLine } from "./shared";

export interface DoctorOptions {
  dependencyRunner?: DependencyCommandRunner;
  details?: boolean;
  inspectors?: DoctorInspectorOverrides;
  json?: boolean;
  terminalTheme?: boolean;
  terminalBackground?: TerminalBackground;
}

export async function actionDoctor(
  runtime: CliRuntime,
  options: DoctorOptions = {},
): Promise<void> {
  if (options.terminalTheme) {
    const evidence = options.terminalBackground ?? (await collectTerminalTheme(runtime));
    if (!evidence) await applyGhosttyConfiguration(runtime);
    printLine(runtime.stdout, formatTerminalThemeReport(runtime, Boolean(options.json), evidence));
    return;
  }

  const inspection = await inspectDoctor(runtime, options);
  const report = buildDoctorReport(
    { platform: runtime.platform, nodeVersion: process.version },
    inspection,
  );

  if (options.json) {
    printLine(runtime.stdout, serializeDoctorJson(report, runtime.now().toISOString()));
    return;
  }

  if (options.details) {
    renderDetailedDoctorReport(runtime, report);
    return;
  }

  renderCompactDoctorReport(runtime, projectDoctorWorkflows(report), report.codexBenchmark);
}
