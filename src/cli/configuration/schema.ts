import type { BenchmarkCase } from "../../adapters/codex/benchmark/types";
import {
  CLI_PATH_STYLES,
  type comparisonKeys,
  sections,
  sharedExecution,
} from "../../configuration-schema.mjs";
import type { ValueKind } from "../../structured-data";
import type { CodexExecutionOptions } from "../../utils/codex-execution";
import { parseTimeoutMilliseconds } from "../../utils/codex-timeout";
import { parseCliColorTheme } from "../palette";
import { isRunCount, parseBenchmarkCase, parseExecutionValue } from "./values";

function execution<K extends keyof CodexExecutionOptions>(field: K) {
  return (input: string) => parseExecutionValue(field, input);
}

export { sections };
type Sections = typeof sections;
export type Section = keyof Sections;
export type ComparisonOffsets = Partial<Record<(typeof comparisonKeys)[number], number>>;
export type Preference = { [S in Section]: keyof Sections[S] }[Section];
type RuleName = { [S in Section]: Sections[S][keyof Sections[S]] }[Section];

const rules = {
  theme: parseCliColorTheme,
  pathStyle: (value: string) => CLI_PATH_STYLES.find((style) => style === value.toLowerCase()),
  model: execution("model"),
  provider: execution("provider"),
  effort: execution("reasoningEffort"),
  retention: execution("sessionRetention"),
  speed: execution("speed"),
  timeout: parseTimeoutMilliseconds,
  models: { list: execution("model") },
  speeds: { list: execution("speed") },
  cases: { list: parseBenchmarkCase },
  integer: "integer",
  boolean: "boolean",
} as const satisfies Record<RuleName, Rule>;

export type PreferenceRule<
  S extends Section,
  K extends keyof Sections[S],
> = (typeof rules)[Sections[S][K] & RuleName];

export function isSection(name: string): name is Section {
  return Object.hasOwn(sections, name);
}

export function supports(section: Section, key: string): key is Preference {
  return Object.hasOwn(sections[section], key);
}

export function isSharedExecutionKey(key: string): key is keyof typeof sharedExecution {
  return Object.hasOwn(sharedExecution, key);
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
  if (!supports(section, key)) return { error: "unknown" };
  const names: Readonly<Record<string, RuleName>> = sections[section];
  const rule = rules[names[key]!];
  const invalid = { error: "invalid" } as const;
  if (rule === "integer") {
    return kind === "integer" && isRunCount(input) ? { value: input } : invalid;
  }
  if (rule === "boolean") {
    return kind === "boolean" && typeof input === "boolean" ? { value: input } : invalid;
  }
  if (typeof rule === "function") {
    const value = kind === "string" ? parseString<Scalar | undefined>(rule, input) : undefined;
    return value === undefined ? invalid : { value };
  }
  if (kind !== "array" || !Array.isArray(input) || !input.length) return invalid;
  const values = [];
  for (const [index, item] of input.entries()) {
    const value = parseString<ListItem>(rule.list, item);
    if (value === undefined) return { ...invalid, index };
    values.push(value);
  }
  return { value: values };
}
