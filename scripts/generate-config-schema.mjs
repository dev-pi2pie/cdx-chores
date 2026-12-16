import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  CLI_COLOR_THEMES,
  CLI_PATH_STYLES,
  CODEX_REASONING_EFFORTS,
  CODEX_SPEEDS,
  SESSION_RETENTION_MODES,
  comparisonKeys,
  sections,
} from "../src/configuration-schema.mjs";

function alternatives(choices) {
  // String.toLowerCase() also maps the Kelvin sign (U+212A) to ASCII k.
  const letter = (c) => (c === "k" ? "[kK\u212A]" : "[" + c + c.toUpperCase() + "]");
  return choices.map((word) => word.replace(/[a-z]/g, letter)).join("|");
}

function choice(values) {
  return {
    type: "string",
    anyOf: [{ enum: values }, { pattern: "^(" + alternatives(values) + ")$" }],
  };
}

function list(items) {
  return { type: "array", minItems: 1, items };
}

const identifier = { type: "string", pattern: "\\S" };
const speed = choice(CODEX_SPEEDS);
const rules = {
  theme: choice(CLI_COLOR_THEMES),
  pathStyle: choice(CLI_PATH_STYLES),
  model: identifier,
  provider: identifier,
  effort: choice(CODEX_REASONING_EFFORTS),
  retention: choice(SESSION_RETENTION_MODES),
  speed,
  timeout: { type: "string", pattern: "^[1-9][0-9]*([mM][sS]|[sSmM])$" },
  models: list(identifier),
  speeds: list(speed),
  cases: list({
    type: "string",
    // The final equals sign separates the speed from a nonblank model ID.
    pattern: "^\\s*\\S[\\s\\S]*=(" + alternatives([...CODEX_SPEEDS, "inherit"]) + ")$",
  }),
  integer: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
  boolean: { type: "boolean" },
};

const descriptions = {
  cli: "Global display and helper defaults. Provider, reasoning effort and session retention also apply to benchmarks.",
  interactive: "Menu overrides for helper settings in this file.",
  "codex-bench":
    "Choose a matrix or explicit cases. Override provider, reasoning effort or session retention from [cli] in this file.",
  "color-theme": "Terminal theme. Use auto to detect the background.",
  "no-color": "Disable ANSI colors. False allows normal terminal color detection.",
  "path-style":
    "Show relative or absolute paths in supported output. Does not change file locations.",
  "codex-model": "Case-sensitive model ID.",
  "codex-provider": "Case-sensitive provider ID used for requests.",
  "codex-speed": "Requested service tier.",
  "codex-reasoning-effort": "Requested reasoning effort. Support depends on the model.",
  "codex-timeout": "Per-attempt timeout up to ten minutes, for example 500ms, 60s or 2m.",
  "session-retention":
    "How to handle new sessions after use. Delete permanently removes them and their descendants.",
  case: "Ordered MODEL=SPEED pairs, for example model-a=fast or model-b=inherit. Repeated pairs are allowed.",
  runs: "Measured trials for each combination or case occurrence.",
  compact: "Show benchmark medians in compact output.",
  "show-token-usage": "Include token usage in the benchmark display.",
};

function object(properties) {
  return { type: "object", properties, additionalProperties: false };
}

function buildSchema() {
  const root = {
    $schema: {
      ...identifier,
      description: "Optional editor schema path or URL for JSON and JSONC.",
    },
  };
  for (const [name, entries] of Object.entries(sections)) {
    const properties = {};
    for (const [key, rule] of Object.entries(entries)) {
      const shape = rules[rule];
      if (!shape || !descriptions[key]) throw new Error("Missing schema definition for " + key);
      const description =
        shape.type === "array" && key !== "case"
          ? "Benchmark matrix. " + descriptions[key] + " Supply one or more entries."
          : descriptions[key];
      properties[key] = { ...shape, description };
    }
    root[name] = { description: descriptions[name], ...object(properties) };
  }
  root["codex-bench"].not = {
    anyOf: comparisonKeys
      .filter((key) => key !== "case")
      .map((key) => ({ required: ["case", key] })),
  };
  return {
    $schema: "http://json-schema.org/draft-04/schema#",
    title: "cdx-chores configuration",
    ...object(root),
  };
}

const target = resolve(import.meta.dirname, "../dist/schemas/cdx-chores.schema.json");
const bytes = Buffer.from(JSON.stringify(buildSchema(), null, 2) + "\n");
mkdirSync(dirname(target), { recursive: true });
let previous;
try {
  previous = readFileSync(target);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
if (!previous?.equals(bytes)) writeFileSync(target, bytes);
