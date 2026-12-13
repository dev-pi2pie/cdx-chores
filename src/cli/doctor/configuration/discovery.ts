import type { ConfigurationHealth } from "./report";

const labels = { user: "User", project: "Project", explicit: "Explicit" };
type FileRow = { label: string; path: string; note?: string };

// A document can parse successfully but still have file-wide schema errors.
// All other file-scope issues prevent the source from loading at all.
function failedToLoad(report: ConfigurationHealth, source: string) {
  return report.issues.some(
    (issue) =>
      issue.source === source &&
      issue.scope === "file" &&
      issue.code !== "CONFIG_ROOT" &&
      issue.code !== "CONFIG_UNKNOWN_SECTION",
  );
}

export function describeDiscovery(report: ConfigurationHealth) {
  const loaded: FileRow[] = [];
  const failed: FileRow[] = [];
  const shadowed: FileRow[] = [];
  const unavailable: string[] = [];
  for (const source of report.sources) {
    const label = labels[source.source];
    if (source.state === "unavailable") unavailable.push(label);
    for (const candidate of source.shadowed) shadowed.push({ label, path: candidate.alias });
    if (!source.selected) continue;

    const shared = source.state === "shared";
    const path = source.selected.alias;
    const notes: string[] = [];
    if (shared) notes.push("shared with project");
    const failure =
      source.state === "inaccessible" || failedToLoad(report, shared ? "project" : source.source);
    if (!failure && source.validation === "invalid") notes.push("validation errors");
    const rows = failure ? failed : loaded;
    rows.push({ label, path, note: notes.join(" · ") });
  }

  const empty =
    report.mode === "automatic" &&
    report.sources.length === 2 &&
    report.sources.every((source) => source.state === "missing");
  const xdg =
    report.mode === "automatic" &&
    report.roots.some((root) => root.variable === "XDG_CONFIG_HOME" && root.state === "available");
  return {
    loaded,
    failed,
    shadowed,
    unavailable,
    empty,
    xdg: xdg ? (report.platform === "win32" ? "%XDG_CONFIG_HOME%" : "$XDG_CONFIG_HOME") : undefined,
  };
}
