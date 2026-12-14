import { formatCodexTimeoutDuration } from "../../../utils/codex-timeout";
import { describeIssue } from "../../configuration/diagnostic";
import type { ConfigurationSnapshot } from "../../configuration/resolution";
import type { Issue } from "../../configuration/validation";
import { resolvePackageVersion } from "../../program/version";

const actions: Record<Issue["code"], string> = {
  inspection: "Check permissions on the file and its parent directories.",
  "drive-relative": "Specify a fully qualified path on the other drive.",
  "unsupported-format": "Use a .toml, .jsonc or .json file.",
  unavailable: "Check the file path, link target and read permissions.",
  "not-regular": "Select a regular file.",
  read: "Check read permissions and retry.",
  changed: "Finish saving the file and retry.",
  "format-conflict": "Use matching filename extensions or select separate files.",
  bytes: "Reduce the file size, including comments and any byte order mark.",
  "invalid-utf8": "Save the file as UTF-8.",
  "unsupported-encoding": "Convert the file to UTF-8.",
  "repeated-bom": "Remove the extra byte order mark.",
  syntax: "Correct the syntax at the reported location.",
  duplicate: "Keep one definition of this key.",
  "definition-conflict": "Reconcile the definitions at both locations.",
  limit: "Reduce the reported resource usage to the indicated limit.",
  root: "Use an object or table containing configuration sections.",
  metadata: "Set $schema to a nonblank string or remove it.",
  "unknown-section":
    "Use only [cli], [interactive] or [codex-bench]. Move only shared helper settings to [cli] and keep command-specific choices on the command line.",
  shape: "Use an object or table at this path.",
  unknown: "Remove this option or move it to a section that supports it.",
  invalid: "Correct the option value or remove it to use the lower-priority setting.",
  conflict: "Remove case or remove the matrix options.",
  workload: "Reduce runs or the number of benchmark combinations.",
};

function projectIssue(issue: Issue) {
  const { code, ...evidence } = issue;
  const matrix = issue.keys?.filter((key) => key !== "case");
  const action =
    code === "conflict" && matrix?.length
      ? "Remove case or remove " + matrix.join(" and ") + "."
      : actions[code];
  return {
    ...evidence,
    code:
      code === "conflict"
        ? "CONFIG_OPTION_CONFLICT"
        : "CONFIG_" + code.replaceAll("-", "_").toUpperCase(),
    severity: "error",
    message: describeIssue(issue),
    ...(issue.locations && { lines: issue.locations.map(({ line }) => line) }),
    action,
  };
}

export function configurationHealth(snapshot: ConfigurationSnapshot, format: "text" | "json") {
  const { discovery, files, status, issues } = snapshot;
  const sources = discovery.sources.map((info) => {
    // Both selections share the project result, including a conflict before parsing.
    const owner = info.state === "shared" ? "project" : info.source;
    const file = files.find((file) => file.source === owner);
    return {
      ...info,
      ...(file && { validation: file.status }),
      // Text groups files by load result. Keep the existing JSON source schema.
      ...(file && format === "text" && { parsed: file.parsed }),
    };
  });
  return {
    packageVersion: resolvePackageVersion(),
    ...discovery,
    sources,
    status,
    issueCount: issues.length,
    issues: issues.map(projectIssue),
  };
}

function projectSection(section: ConfigurationSnapshot["sections"]["cli"]) {
  if (!section.effective) return { status: section.status, effective: null };
  const effective = { ...section.effective };
  const timeout = effective["codex-timeout"];
  if (typeof timeout?.value === "number") {
    effective["codex-timeout"] = { ...timeout, value: formatCodexTimeoutDuration(timeout.value) };
  }
  return {
    status: section.status,
    effective,
    ...(section.status === "valid" &&
      section.workload && {
        selection: effective.case ? "cases" : "matrix",
        workload: section.workload,
      }),
  };
}

export function configurationReport(snapshot: ConfigurationSnapshot, format: "text" | "json") {
  const visible = Object.entries(snapshot.sections).filter(([, section]) => section.visible);
  return {
    ...configurationHealth(snapshot, format),
    sections: Object.fromEntries(visible.map(([name, section]) => [name, projectSection(section)])),
  };
}

export type ConfigurationHealth = ReturnType<typeof configurationHealth>;
export type ConfigurationReport = ReturnType<typeof configurationReport>;
