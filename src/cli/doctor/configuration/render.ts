import { printLine } from "../../actions/shared";
import { getCliColors } from "../../colors";
import type { PreferenceValue } from "../../configuration/schema";
import { safeTerminalText } from "../../terminal-text";
import type { CliRuntime } from "../../types";
import type { ConfigurationHealth, ConfigurationReport } from "./report";

function displayValue(value: PreferenceValue | null) {
  if (value === null) return "inherited";
  if (!Array.isArray(value)) return String(value);
  return value
    .map((item) =>
      typeof item === "string" ? item : item.model + "=" + (item.requestedSpeed ?? "inherit"),
    )
    .join(", ");
}

export function renderConfigurationHealth(
  runtime: CliRuntime,
  report: ConfigurationHealth,
  view: "summary" | "details" | "config",
) {
  const { stdout } = runtime;
  const pc = getCliColors(runtime, stdout);
  const line = (value: string) => printLine(stdout, safeTerminalText(value));
  printLine(stdout, pc.bold("Configuration") + "  " + report.status + " · " + report.mode);
  if (view !== "summary") {
    line(
      "  cdx-chores " + report.packageVersion + (view === "config" ? " · " + report.platform : ""),
    );
    for (const root of report.roots) {
      line(
        "  " + root.variable + "  " + root.state + (root.origin ? " (" + root.origin + ")" : ""),
      );
    }
  }

  for (const source of report.sources) {
    const selected = source.selected;
    const parts = [
      source.source,
      selected?.alias,
      selected?.format,
      source.state,
      source.validation,
    ];
    line("  " + parts.filter(Boolean).join(" · "));
    if (view === "summary") continue;
    if (view === "details" && source.candidates.length > 1) {
      line("    Search order");
      for (const candidate of source.candidates) line("      " + candidate.alias);
    }
    for (const other of source.shadowed) line("    " + other.alias + " · shadowed");
  }

  for (const issue of report.issues) {
    line("  " + issue.code + " · " + issue.scope + " · " + issue.message);
    line("    " + issue.action);
  }
}

export function renderConfigurationReport(runtime: CliRuntime, report: ConfigurationReport) {
  const { stdout } = runtime;
  const pc = getCliColors(runtime, stdout);
  renderConfigurationHealth(runtime, report, "config");
  for (const [name, section] of Object.entries(report.sections)) {
    printLine(stdout);
    printLine(stdout, pc.bold("[" + name + "]") + "  " + section.status);
    if (!section.effective) continue;
    for (const [key, { value, source }] of Object.entries(section.effective)) {
      const label = source === "inherited" ? "" : " (" + source + ")";
      printLine(stdout, "  " + key.padEnd(24) + safeTerminalText(displayValue(value)) + label);
    }
    if (section.workload) {
      const { pairs, warmups, measured, total } = section.workload;
      printLine(
        stdout,
        `  ${section.selection} · pairs ${pairs} · warm-ups ${warmups} · measured ${measured} · total ${total}`,
      );
    }
  }
  const count = report.issueCount;
  const plural = count === 1 ? "" : "s";
  printLine(stdout);
  printLine(stdout, `${count} issue${plural} · ${count} action${plural}`);
}
