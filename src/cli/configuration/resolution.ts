import { DEFAULT_CODEX_REQUEST_TIMEOUT_MS } from "../../utils/codex-timeout";
import { resolveCodexSessionRetention } from "../../utils/codex-session-retention";
import { resolveCodexExecution } from "../../utils/codex-execution";
import type { ConfigurationLoad } from "./loader";
import { resolveComparison, type Layer } from "./comparison";
import {
  isSharedExecutionKey,
  sections,
  type ComparisonOffsets,
  type Preference,
  type PreferenceRule,
  type PreferenceValue,
  type Section,
} from "./schema";
import {
  comparisonConflict,
  comparisonKeys,
  sectionNames,
  validateFile,
  type Issue,
  type Source,
} from "./validation";
import { countWorkload } from "./workload";

type Normalized<Rule> = Rule extends "integer"
  ? number
  : Rule extends "boolean"
    ? boolean
    : Rule extends { list: (value: string) => infer Item }
      ? Item[]
      : Rule extends (value: string) => infer Value
        ? NonNullable<Value>
        : never;

// Only values explicitly supplied and normalized by the CLI option parsers belong here.
export type CliOverrides = {
  [S in Section]?: { [K in keyof (typeof sections)[S]]?: Normalized<PreferenceRule<S, K>> };
};

type Setting = { value: PreferenceValue | null; source: Source; sourceSection?: Section };
type Effective = Partial<Record<Preference, Setting>>;
type SectionResult = { visible: boolean } & (
  | { status: "blocked"; effective: null }
  | { status: "invalid"; effective: Effective | null }
  | {
      status: "valid";
      effective: Effective;
      workload?: NonNullable<ReturnType<typeof countWorkload>>;
    }
);

function fallback(section: Section, key: Preference): PreferenceValue | null {
  switch (key) {
    case "color-theme":
      return "auto";
    case "path-style":
      return "relative";
    case "codex-timeout":
      return DEFAULT_CODEX_REQUEST_TIMEOUT_MS;
    case "codex-reasoning-effort":
      return section === "codex-bench" ? null : resolveCodexExecution().reasoningEffort;
    case "session-retention":
      return resolveCodexSessionRetention(undefined);
    case "runs":
      return 3;
    case "no-color":
    case "compact":
    case "show-token-usage":
      return false;
    default:
      return null;
  }
}

function resolveSetting(section: Section, key: Preference, layers: Layer[]): Setting {
  const useCli =
    section === "interactive" || (section === "codex-bench" && isSharedExecutionKey(key));
  for (const { source, values } of layers) {
    const value = values[section]?.[key];
    if (value !== undefined) {
      return source === "cli" ? { source, value } : { source, value, sourceSection: section };
    }
    // Check both sections of one file before falling through to the next file.
    if (useCli && source !== "cli") {
      const shared = values.cli?.[key];
      if (shared !== undefined) return { source, value: shared, sourceSection: "cli" };
    }
  }
  const value = fallback(section, key);
  return { source: value === null ? "inherited" : "default", value };
}

function resolveSettings(
  section: Section,
  layers: Layer[],
  comparison: ReturnType<typeof resolveComparison>,
) {
  const effective: Effective = {};
  for (const key of Object.keys(sections[section]) as Preference[]) {
    const axis = section === "codex-bench" && comparisonKeys.find((k) => k === key);
    if (axis) {
      if (comparison.case ? axis !== "case" : axis === "case") continue;
      effective[key] = comparison[axis] ?? { source: "inherited", value: null };
    } else {
      effective[key] = resolveSetting(section, key, layers);
    }
  }
  return effective;
}

function workloadFor(effective: Effective) {
  const count = (key: Preference) => {
    const value = effective[key]?.value;
    return Array.isArray(value) ? value.length : 1;
  };
  const selection = effective.case
    ? { cases: count("case") }
    : { models: count("codex-model"), speeds: count("codex-speed") };
  return countWorkload(selection, effective.runs!.value as number);
}

export function resolveConfiguration(
  load: ConfigurationLoad,
  cli: CliOverrides = {},
  offsets: ComparisonOffsets = {},
) {
  const files = load.files.map(validateFile);
  const issues = files.flatMap((file) => file.issues);
  const conflict = cli["codex-bench"] && comparisonConflict(cli["codex-bench"]);
  if (conflict)
    issues.push({
      code: "conflict",
      source: "cli",
      section: "codex-bench",
      scope: "command",
      keys: conflict,
    });

  // Named files take precedence over automatic files regardless of read order.
  // The caller may reuse the CLI arrays. Their contents must stay in sync with the counts.
  const layers: Layer[] = [{ source: "cli", values: structuredClone(cli) }];
  for (const source of ["explicit", "project", "user"] as const) {
    const file = files.find((f) => f.source === source);
    if (file) layers.push(file);
  }

  const preset = load.discovery.sources.find((info) => info.role === "preset");
  const comparison = resolveComparison(layers, !!preset, offsets);
  function contributors(effective: Effective) {
    return (["runs", ...comparisonKeys] as const).flatMap((key) => {
      const origin = effective[key]?.source;
      if (!origin || origin === "inherited") return [];
      const sources: Source[] = origin === "combined" ? ["cli", "explicit"] : [origin];
      return sources.map((source) => {
        const location = files
          .find((file) => file.source === source)
          ?.keyPosition(["codex-bench", key]);
        return { key, source, ...(location && { location }) };
      });
    });
  }
  const mixed = comparisonConflict(comparison);
  if (mixed && !issues.some((issue) => issue.section === "codex-bench")) {
    issues.push({
      code: "conflict",
      source: "effective",
      scope: "command",
      section: "codex-bench",
      path: preset?.selected?.alias,
      keys: mixed,
      contributors: contributors(comparison),
    });
  }

  const blocked = issues.some((issue) => blocksSection(issue));
  // Invalid shared settings have an issue instead of a normalized value.
  const hasSharedSettings =
    files.some(({ values }) => Object.keys(values.cli ?? {}).some(isSharedExecutionKey)) ||
    issues.some((issue) => issue.scope === "shared");
  const results = {} as Record<Section, SectionResult>;
  for (const section of sectionNames) {
    const visible =
      section !== "codex-bench" ||
      hasSharedSettings ||
      layers.some(({ values }) => values[section] !== undefined);
    if (issues.some((issue) => issue.section === section)) {
      // Execution errors leave display preferences available to unrelated commands.
      const effective =
        section === "cli" && !blocked
          ? {
              "color-theme": resolveSetting("cli", "color-theme", layers),
              "no-color": resolveSetting("cli", "no-color", layers),
              "path-style": resolveSetting("cli", "path-style", layers),
            }
          : null;
      results[section] = { visible, status: "invalid", effective };
    } else if (issues.some((issue) => blocksSection(issue, section))) {
      results[section] = { visible, status: "blocked", effective: null };
    } else {
      const effective = resolveSettings(section, layers, comparison);
      // A default benchmark still needs checked counts even when omitted from Doctor.
      if (section !== "codex-bench") {
        results[section] = { visible, status: "valid", effective };
        continue;
      }
      const workload = workloadFor(effective);
      if (workload) {
        results[section] = { visible, status: "valid", effective, workload };
        continue;
      }
      issues.push({
        code: "workload",
        source: "effective",
        scope: "command",
        section,
        contributors: contributors(effective),
      });
      results[section] = { visible, status: "invalid", effective: null };
    }
  }

  return {
    discovery: load.discovery,
    files: files.map(({ source, parsed, issues }) => ({
      source,
      parsed,
      status: issues.length ? ("invalid" as const) : ("valid" as const),
    })),
    status: issues.length ? ("invalid" as const) : ("healthy" as const),
    sections: results,
    issues,
  };
}

export type ConfigurationSnapshot = ReturnType<typeof resolveConfiguration>;

// Commands without an execution section depend only on file and global settings.
function blocksSection(issue: Issue, section?: Section): boolean {
  switch (issue.scope) {
    case "file":
    case "global":
      return true;
    case "shared":
      return section !== undefined;
    case "helper":
      return section === "cli" || section === "interactive";
    case "command":
      return section === issue.section;
  }
}

export function blockingIssue(snapshot: ConfigurationSnapshot, section?: Section) {
  return snapshot.issues.find((issue) => blocksSection(issue, section));
}
