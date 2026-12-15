import { safeTerminalText } from "../terminal-text";
import type { Issue } from "./validation";

const problems: Record<Issue["code"], string> = {
  inspection: "Could not inspect file",
  "drive-relative": "Ambiguous drive-relative path",
  "unsupported-format": "Unsupported file extension",
  unavailable: "File missing or unreadable",
  "not-regular": "Expected a regular file",
  read: "Could not read file",
  changed: "File changed while reading",
  "format-conflict": "One file selected with different formats",
  bytes: "File too large",
  "invalid-utf8": "Invalid UTF-8",
  "unsupported-encoding": "Unsupported encoding",
  "repeated-bom": "Repeated byte order mark",
  syntax: "Invalid syntax",
  duplicate: "Duplicate definition",
  "definition-conflict": "Conflicting definitions",
  limit: "Parser limit exceeded",
  root: "Expected an object or table at the root",
  metadata: "Expected a nonblank schema reference",
  "unknown-section": "Unknown section",
  shape: "Expected an object or table",
  unknown: "Unknown option",
  invalid: "Invalid option value",
  conflict: "Conflicting options",
  workload: "Unsafe benchmark workload",
};

export function describeIssue(issue: Issue) {
  const where = issue.selections
    ? issue.selections.map(({ alias, format }) => `${alias} (${format})`).join(" · ")
    : [issue.path, issue.section].filter(Boolean).join(" · ");
  const keys = issue.contributors
    ? undefined
    : issue.keys?.join(issue.code === "unknown-section" ? "." : ", ");
  const locations = issue.locations?.map(({ line, column }) => line + ":" + column).join(", ");
  const limit = issue.maximum === undefined ? undefined : issue.limit + " maximum " + issue.maximum;
  const contributors = issue.contributors
    ?.map(
      ({ key, source, location }) =>
        (source === "cli" ? "--" : "") +
        key +
        " (" +
        source +
        (location ? " " + location.line + ":" + location.column : "") +
        ")",
    )
    .join(", ");
  return safeTerminalText(
    [where, problems[issue.code], keys, locations, limit, contributors].filter(Boolean).join(" · "),
  );
}
