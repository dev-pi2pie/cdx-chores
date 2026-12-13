import type { BenchmarkCase } from "../../adapters/codex/benchmark/types";
import type { ValueKind } from "../../structured-data";
import type { CodexExecutionOptions } from "../../utils/codex-execution";
import { parseTimeoutMilliseconds } from "../../utils/codex-timeout";
import { parseCliColorTheme } from "../palette";
import { isRunCount, parseBenchmarkCase, parseExecutionValue } from "./values";

function execution<K extends keyof CodexExecutionOptions>(field: K) {
  return (input: string) => parseExecutionValue(field, input);
}

const common = {
  "codex-provider": execution("provider"),
  "codex-reasoning-effort": execution("reasoningEffort"),
  "session-retention": execution("sessionRetention"),
};

const helper = {
  ...common,
  "codex-model": execution("model"),
  "codex-speed": execution("speed"),
  "codex-timeout": parseTimeoutMilliseconds,
};

const benchmark = {
  ...common,
  "codex-model": { list: helper["codex-model"] },
  "codex-speed": { list: helper["codex-speed"] },
  case: { list: parseBenchmarkCase },
  runs: "integer",
  compact: "boolean",
  "show-token-usage": "boolean",
} as const;

export const sections = {
  cli: { "color-theme": parseCliColorTheme },
  interactive: helper,
  "rename.file": helper,
  "rename.batch": helper,
  "data.query.codex": helper,
  "data.stack": helper,
  "md.pdf-profile.codex": helper,
  "md.pdf-template.codex": helper,
  "md.pdf-project.codex": helper,
  "codex-bench": benchmark,
};

export type Section = keyof typeof sections;
export type Preference = keyof typeof helper | keyof typeof benchmark | "color-theme";

export function isSection(name: string): name is Section {
  return Object.hasOwn(sections, name);
}

export function supports(section: Section, key: string): key is Preference {
  return Object.hasOwn(sections[section], key);
}

type Scalar = string | number | boolean;
type ListItem = string | BenchmarkCase;
type Rule =
  | "integer"
  | "boolean"
  | ((value: string) => Scalar | undefined)
  | { list: (value: string) => ListItem };
export type PreferenceValue = Scalar | ListItem[];
type ParsedPreference =
  | { value: PreferenceValue }
  | { error: "unknown" | "invalid"; index?: number };

function parseString<T>(parse: (value: string) => T, value: unknown) {
  if (typeof value !== "string") return undefined;
  try {
    return parse(value);
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}

export function parsePreference(
  section: Section,
  key: string,
  kind: ValueKind,
  input: unknown,
): ParsedPreference {
  const rules: Readonly<Record<string, Rule>> = sections[section];
  if (!supports(section, key)) return { error: "unknown" };
  const rule = rules[key]!;
  const invalid = { error: "invalid" } as const;
  if (rule === "integer") {
    return kind === "integer" && isRunCount(input) ? { value: input } : invalid;
  }
  if (rule === "boolean") {
    return kind === "boolean" && typeof input === "boolean" ? { value: input } : invalid;
  }
  if (typeof rule === "function") {
    const value = kind === "string" ? parseString(rule, input) : undefined;
    return value === undefined ? invalid : { value };
  }
  if (kind !== "array" || !Array.isArray(input) || !input.length) return invalid;
  const values = [];
  for (const [index, item] of input.entries()) {
    const value = parseString(rule.list, item);
    if (value === undefined) return { ...invalid, index };
    values.push(value);
  }
  return { value: values };
}
