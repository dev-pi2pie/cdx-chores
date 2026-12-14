import { DEFAULT_CODEX_REQUEST_TIMEOUT_MS } from "../../utils/codex-timeout";
import { resolveCodexSessionRetention } from "../../utils/codex-session-retention";
import { resolveCodexExecution } from "../../utils/codex-execution";
import type { ConfigurationLoad } from "./loader";
import {
  sections,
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
  type Settings,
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

type Layer = { source: Source; values: Settings };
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
    case "codex-timeout":
      return DEFAULT_CODEX_REQUEST_TIMEOUT_MS;
    case "codex-reasoning-effort":
      return section === "codex-bench" ? null : resolveCodexExecution().reasoningEffort;
    case "session-retention":
      return resolveCodexSessionRetention(undefined);
    case "runs":
      return 3;
    case "compact":
    case "show-token-usage":
      return false;
    default:
      return null;
  }
}

function resolveSetting(section: Section, key: Preference, layers: Layer[]): Setting {
  for (const { source, values } of layers) {
    const value = values[section]?.[key];
    if (value !== undefined) {
      return source === "cli" ? { source, value } : { source, value, sourceSection: section };
    }
    // Check both sections of one file before falling through to the next file.
    if (section === "interactive" && source !== "cli") {
      const shared = values.cli?.[key];
      if (shared !== undefined) return { source, value: shared, sourceSection: "cli" };
    }
  }
  const value = fallback(section, key);
  return { source: value === null ? "inherited" : "default", value };
}

function resolveSettings(section: Section, layers: Layer[]) {
  const effective: Effective = {};
  const benchmark = section === "codex-bench";
  const selection = benchmark
    ? layers.find(({ values }) =>
        comparisonKeys.some((key) => values[section]?.[key] !== undefined),
      )
    : undefined;
  const cases = selection?.values[section]?.case;
  for (const key of Object.keys(sections[section]) as Preference[]) {
    const comparison = benchmark && comparisonKeys.some((k) => k === key);
    if (comparison) {
      if (cases && key !== "case") continue;
      if (!cases && key === "case") continue;
    }
    effective[key] = resolveSetting(section, key, comparison && selection ? [selection] : layers);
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

export function resolveConfiguration(load: ConfigurationLoad, cli: CliOverrides = {}) {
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

  // Explicit and automatic files are mutually exclusive. Never depend on read completion order.
  // The caller may reuse the CLI arrays. Their contents must stay in sync with the counts.
  const layers: Layer[] = [{ source: "cli", values: structuredClone(cli) }];
  for (const source of ["explicit", "project", "user"] as const) {
    const file = files.find((f) => f.source === source);
    if (file) layers.push(file);
  }

  const blocked = issues.some((issue) => issue.scope === "file" || issue.scope === "global");
  const helperError = issues.some((issue) => issue.scope === "helper");
  const results = {} as Record<Section, SectionResult>;
  for (const section of sectionNames) {
    const visible =
      section !== "codex-bench" || layers.some(({ values }) => values[section] !== undefined);
    if (issues.some((issue) => issue.section === section)) {
      // A bad helper preference must not disable the palette for unrelated commands.
      const effective =
        section === "cli" && !blocked
          ? { "color-theme": resolveSetting("cli", "color-theme", layers) }
          : null;
      results[section] = { visible, status: "invalid", effective };
    } else if (blocked || (helperError && section === "interactive")) {
      results[section] = { visible, status: "blocked", effective: null };
    } else {
      const effective = resolveSettings(section, layers);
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
      const contributors = (["runs", ...comparisonKeys] as const).flatMap((key) => {
        const source = effective[key]?.source;
        if (!source || source === "inherited") return [];
        const location = files.find((file) => file.source === source)?.keyPosition([section, key]);
        return [{ key, source, ...(location && { location }) }];
      });
      issues.push({
        code: "workload",
        source: "effective",
        scope: "command",
        section,
        contributors,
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

// Commands without helper or benchmark options still depend on global settings.
export function blockingIssue(snapshot: ConfigurationSnapshot, section?: Section) {
  return snapshot.issues.find(
    (issue) =>
      issue.scope === "file" ||
      issue.scope === "global" ||
      (issue.scope === "helper" && (section === "cli" || section === "interactive")) ||
      (issue.scope === "command" && section === issue.section),
  );
}
