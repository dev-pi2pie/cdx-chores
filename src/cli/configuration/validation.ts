import {
  createPositionLookup,
  type Diagnostic,
  type Path,
  type Position,
  type Span,
} from "../../structured-data";
import { comparisonKeys } from "../../configuration-schema.mjs";
import type { LoadedFile } from "./loader";
import type { FileSource } from "./paths";
import {
  isSection,
  isSharedExecutionKey,
  parsePreference,
  sections,
  supports,
  type Preference,
  type PreferenceValue,
  type Section,
} from "./schema";

export type Preferences = Partial<Record<Preference, PreferenceValue>>;
export type Settings = Partial<Record<Section, Preferences>>;
export type Source = FileSource | "cli" | "default" | "inherited" | "combined";
type Failure = Extract<LoadedFile, { failure: unknown }>["failure"];
type FormatConflict = Extract<Failure, { code: "format-conflict" }>;

export interface Issue {
  code:
    | Failure["code"]
    | Diagnostic["code"]
    | "root"
    | "metadata"
    | "unknown-section"
    | "shape"
    | "unknown"
    | "invalid"
    | "conflict"
    | "workload";
  source: FileSource | "cli" | "effective";
  path?: string;
  scope: "file" | "global" | "shared" | "helper" | "command";
  section?: string;
  keys?: string[];
  locations?: Position[];
  limit?: string;
  maximum?: number;
  other?: FormatConflict["other"];
  selections?: FormatConflict["selections"];
  contributors?: { key: Preference; source: Source; location?: Position }[];
}

export const sectionNames = Object.keys(sections) as Section[];
export { comparisonKeys };

function optionScope(section: Section, key: string): Issue["scope"] {
  if (section !== "cli") return "command";
  if (isSharedExecutionKey(key)) return "shared";
  return supports("interactive", key) ? "helper" : "global";
}

export function comparisonConflict(values: Record<string, unknown>) {
  const keys = comparisonKeys.filter(
    (key) => Object.hasOwn(values, key) && values[key] !== undefined,
  );
  return keys.includes("case") && keys.length > 1 ? keys : undefined;
}

// File-local state, including the lazy position lookup, lives only until resolution finishes.
export function validateFile(file: LoadedFile) {
  const values: Settings = {};
  const issues: Issue[] = [];
  const site = { source: file.source, path: file.alias };
  let lookup: ReturnType<typeof createPositionLookup> | undefined;
  function position(span: Span): Position {
    if (!("text" in file)) throw Error("Missing configuration text");
    lookup ??= createPositionLookup(file.text);
    return lookup(span.start);
  }
  function keyPosition(path: Path) {
    if ("result" in file && file.result.ok) {
      const origin = file.result.origin(path);
      const span = origin?.key ?? origin?.value;
      if (span) return position(span);
    }
  }
  const parsed = "result" in file && file.result.ok;
  const validated = { source: file.source, parsed, values, issues, keyPosition };
  if ("failure" in file) {
    const failure = file.failure;
    issues.push({
      ...site,
      scope: "file",
      code: failure.code,
      ...(failure.code === "bytes" && { limit: "bytes", maximum: failure.maximum }),
      ...(failure.code === "format-conflict" && {
        other: failure.other,
        selections: failure.selections,
      }),
    });
    return validated;
  }
  if (!file.result.ok) {
    const diagnostic = file.result.diagnostic;
    const locations = [position(diagnostic.at)];
    if ("firstDefinition" in diagnostic) locations.unshift(position(diagnostic.firstDefinition));
    issues.push({
      ...site,
      scope: "file",
      code: diagnostic.code,
      locations,
      ...(diagnostic.code === "limit" && { limit: diagnostic.limit, maximum: diagnostic.maximum }),
    });
    return validated;
  }

  const { value, origin } = file.result;
  function report(issue: Omit<Issue, "source">, ...spans: (Span | undefined)[]) {
    const locations = spans.flatMap((span) => (span ? [position(span)] : []));
    issues.push({ ...site, ...issue, ...(locations.length && { locations }) });
  }

  function visitSection(section: Section, input: unknown) {
    const scope = section === "cli" ? "global" : "command";
    const preferences: Preferences = {};
    values[section] = preferences;
    const node = origin([section])!;
    if (node.kind !== "object") {
      report({ code: "shape", scope, section }, node.value ?? node.key);
      return;
    }
    const options = input as Record<string, unknown>;
    for (const [key, raw] of Object.entries(options)) {
      const option = origin([section, key])!;
      const parsed = parsePreference(section, key, option.kind, raw);
      if ("error" in parsed) {
        const span = parsed.index === undefined ? option : origin([section, key, parsed.index])!;
        report(
          { code: parsed.error, scope: optionScope(section, key), section, keys: [key] },
          parsed.error === "unknown" ? option.key : (span.value ?? span.key),
        );
      } else if (supports(section, key)) {
        preferences[key] = parsed.value;
      }
    }
    const keys = section === "codex-bench" && comparisonConflict(options);
    if (keys)
      report(
        { code: "conflict", scope, section, keys },
        ...keys.map((key) => origin([section, key])?.key),
      );
  }

  const root = origin([])!;
  if (root.kind !== "object") {
    report({ code: "root", scope: "file" }, root.value);
  } else {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      // Editor references are opaque. Never follow them or retain them as preferences.
      if (key === "$schema" && (file.format === "json" || file.format === "jsonc")) {
        if (typeof child !== "string" || !child.trim()) {
          report({ code: "metadata", scope: "file", keys: [key] }, origin([key])?.value);
        }
        continue;
      }
      if (isSection(key)) visitSection(key, child);
      else {
        const node = origin([key])!;
        report({ code: "unknown-section", scope: "file", keys: [key] }, node.key ?? node.value);
      }
    }
  }
  return validated;
}
