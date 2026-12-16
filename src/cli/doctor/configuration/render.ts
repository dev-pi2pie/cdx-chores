import type { Preference, PreferenceValue } from "../../configuration/schema";
import { getDisplayWidth } from "../../text-display-width";
import type { CliRuntime } from "../../types";
import { describeDiscovery, discoveryNotes, sourceLabel, sourceRole } from "./discovery";
import { configurationOutput, type ConfigurationOutput } from "./output";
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

function renderDetails({ line, heading, field }: ConfigurationOutput, report: ConfigurationHealth) {
  heading("Configuration", report.status + " · " + report.mode, discoveryNotes[report.mode]);
  line("  cdx-chores " + report.packageVersion);
  for (const root of report.roots) {
    line("  " + root.variable + "  " + root.state + (root.origin ? " (" + root.origin + ")" : ""));
  }
  for (const source of report.sources) {
    const label = sourceLabel(report, source.source);
    const details = [
      source.selected?.format,
      source.sharedWith ? "shared with " + sourceLabel(report, source.sharedWith) : source.state,
      source.validation,
    ]
      .filter(Boolean)
      .join(" · ");
    if (source.selected) field(label + " ·", source.selected.alias, "· " + details, 0);
    else line("  " + label + " · " + details);
    if (source.candidates.length > 1) {
      line("    Search order");
      for (const candidate of source.candidates) line("      " + candidate.alias);
    }
    for (const other of source.shadowed) line("    " + other.alias + " · shadowed");
  }
}

export function renderConfigurationHealth(
  runtime: CliRuntime,
  report: ConfigurationHealth,
  view: "summary" | "details",
) {
  const output = configurationOutput(runtime);
  const { line, heading } = output;
  if (view === "details") renderDetails(output, report);
  else {
    const { loaded, failed, unavailable, showEmptyProject, empty } = describeDiscovery(report);
    const context =
      report.mode === "disabled" ? "· discovery disabled" : empty ? "· no config files" : "";
    heading("Configuration:", report.status, context);
    for (const label of unavailable) line("  " + label + " discovery unavailable");
    if (showEmptyProject) line("  Project: no config file");
    for (const { label, path, note } of loaded)
      output.field(label + ":", path, note ? "· " + note : "", 0);
    for (const { label, path, note } of failed)
      output.field(label + ":", path, "· failed" + (note ? " · " + note : ""), 0);
  }
  for (const issue of report.issues) {
    output.diagnostic(issue.code, issue.scope + " · " + issue.message);
    line("    " + issue.action);
  }
}

function renderDiscovery(
  { line, heading, field }: ConfigurationOutput,
  report: ConfigurationHealth,
) {
  const { loaded, failed, shadowed, unavailable, showEmptyProject, empty, xdg } =
    describeDiscovery(report);
  heading("Configuration");
  field("Version", report.packageVersion);
  field("Platform", report.platform);
  field("Discovery", report.mode, discoveryNotes[report.mode]);
  if (xdg) field("User root", xdg);
  if (empty) field("Files", "none");
  if (report.mode === "disabled") field("Files", "skipped");
  for (const label of unavailable) line("  " + label + " discovery unavailable");
  if (showEmptyProject) field("Project", "no config file");
  for (const [title, rows] of [
    ["Loaded files", loaded],
    ["Failed selections", failed],
    ["Shadowed files", shadowed],
  ] as const) {
    if (!rows.length) continue;
    line();
    heading(title);
    const width = Math.max(12, ...rows.map(({ label }) => getDisplayWidth(label) + 2));
    for (const { label, path, note } of rows) field(label, path, note ? "· " + note : "", width);
  }
}

function renderIssues(
  { line, heading, diagnostic }: ConfigurationOutput,
  report: ConfigurationHealth,
) {
  if (!report.issueCount) return;
  line();
  heading("Issues");
  for (const issue of report.issues) {
    const origin = sourceRole(report, issue.source) ?? issue.source;
    if (
      issue.code === "CONFIG_OPTION_CONFLICT" &&
      issue.keys &&
      issue.locations?.length === issue.keys.length
    ) {
      diagnostic(issue.code, issue.scope + " · [" + issue.section + "]");
      line("  " + origin + "    " + issue.path);
      for (const [i, location] of issue.locations.entries()) {
        line("    " + location.line + ":" + location.column + "    " + issue.keys[i]);
      }
    } else {
      diagnostic(issue.code, issue.scope + " · " + origin + " · " + issue.message);
    }
  }
  line();
  heading("Actions");
  for (const issue of report.issues) line("  " + issue.action);
}

const settingOrder = [
  "color-theme",
  "no-color",
  "path-style",
  "case",
  "codex-model",
  "codex-provider",
  "codex-speed",
  "codex-reasoning-effort",
  "codex-timeout",
  "session-retention",
  "runs",
  "compact",
  "show-token-usage",
];

function usesSharedSettings({ cli, interactive }: ConfigurationReport["sections"]) {
  const shared = cli?.effective;
  if (
    !shared ||
    cli.status !== "valid" ||
    interactive?.status !== "valid" ||
    !interactive.effective
  )
    return false;
  return Object.entries(interactive.effective).every(([key, setting]) => {
    const other = shared[key as Preference];
    return (
      other &&
      setting.value === other.value &&
      setting.source === other.source &&
      setting.sourceSection === other.sourceSection
    );
  });
}

export function renderConfigurationReport(runtime: CliRuntime, report: ConfigurationReport) {
  const output = configurationOutput(runtime);
  const { line, heading, field } = output;
  const count = report.issueCount;
  const plural = count === 1 ? "" : "s";
  heading("cdx-chores doctor config");
  line();
  line(`${count} issue${plural} · ${count} action${plural}`);
  line();
  renderDiscovery(output, report);
  for (const [name, section] of Object.entries(report.sections)) {
    line();
    heading("[" + name + "]", section.status === "valid" ? "" : section.status);
    if (!section.effective) continue;
    if (name === "interactive" && usesSharedSettings(report.sections)) {
      line("  Uses [cli] helper settings");
      continue;
    }
    const entries = Object.entries(section.effective).sort(
      ([a], [b]) => settingOrder.indexOf(a) - settingOrder.indexOf(b),
    );
    for (const [key, { value, source, sourceSection }] of entries) {
      const label = source === "cli" ? "CLI flag" : (sourceRole(report, source) ?? source);
      const origin = sourceSection ? label + " [" + sourceSection + "]" : label;
      field(key, displayValue(value), source === "inherited" ? "" : "(" + origin + ")", 24);
    }
    if (section.workload) {
      const { pairs, warmups, measured, total } = section.workload;
      line(
        `  ${section.selection} · pairs ${pairs} · warm-ups ${warmups} · measured ${measured} · total ${total}`,
      );
    }
  }
  renderIssues(output, report);
}
