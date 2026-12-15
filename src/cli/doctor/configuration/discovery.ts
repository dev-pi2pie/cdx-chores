import type { FileRole, FileSource } from "../../configuration/paths";
import type { Source } from "../../configuration/validation";
import type { ConfigurationHealth } from "./report";

const labels: Record<FileRole | FileSource, string> = {
  user: "User",
  project: "Project",
  explicit: "Explicit",
  "explicit-user": "Explicit User",
  "explicit-project": "Explicit Project",
  preset: "Preset",
};

export function sourceRole(report: ConfigurationHealth, source: Source | "effective") {
  return report.sources.find((entry) => entry.source === source)?.role;
}

export function sourceLabel(report: ConfigurationHealth, source: FileSource) {
  return labels[sourceRole(report, source) ?? source];
}

export const discoveryNotes = {
  automatic: "",
  combined: "(automatic + explicit)",
  explicit: "(automatic skipped)",
  disabled: "",
};

type FileRow = { label: string; path: string; note?: string };

export function describeDiscovery(report: ConfigurationHealth) {
  const loaded: FileRow[] = [];
  const failed: FileRow[] = [];
  const shadowed: FileRow[] = [];
  const unavailable: string[] = [];
  for (const source of report.sources) {
    const label = sourceLabel(report, source.source);
    if (source.state === "unavailable") unavailable.push(label);
    for (const candidate of source.shadowed) shadowed.push({ label, path: candidate.alias });
    if (!source.selected) continue;

    const path = source.selected.alias;
    const notes: string[] = [];
    if (source.sharedWith) notes.push("shared with " + sourceLabel(report, source.sharedWith));
    const failure = source.parsed === false || source.state === "inaccessible";
    if (!failure && source.validation === "invalid") notes.push("validation errors");
    const rows = failure ? failed : loaded;
    rows.push({ label, path, note: notes.join(" · ") });
  }

  const projectMissing = report.sources.some(
    (source) => source.source === "project" && source.state === "missing",
  );
  const userState = report.sources.find((source) => source.source === "user")?.state;
  const empty = report.mode === "automatic" && projectMissing && userState === "missing";
  const xdg =
    (report.mode === "automatic" || report.mode === "combined") &&
    report.roots.some((root) => root.variable === "XDG_CONFIG_HOME" && root.state === "available");
  return {
    loaded,
    failed,
    shadowed,
    unavailable,
    showEmptyProject: userState === "unavailable" && projectMissing,
    empty,
    xdg: xdg ? (report.platform === "win32" ? "%XDG_CONFIG_HOME%" : "$XDG_CONFIG_HOME") : undefined,
  };
}
