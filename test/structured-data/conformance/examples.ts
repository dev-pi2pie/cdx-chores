import assert from "node:assert/strict";
import {
  createPositionLookup,
  decodeStructuredData,
  parseStructuredData,
  type Format,
  type Path,
} from "../../../src/structured-data";

const formats = ["json", "jsonc", "toml"] as const;

function document(text: string, format: Format) {
  const decoded = decodeStructuredData(Buffer.from("\ufeff" + text));
  assert(decoded.ok);
  assert.equal(decoded.text, text);
  const result = parseStructuredData(decoded.text, format);
  assert(result.ok, format);
  return result;
}

function equivalent(toml: string, settings: Record<string, unknown>) {
  const json = JSON.stringify(settings, null, 2);
  const examples = { toml, json, jsonc: "// 😀\r" + json.replace(/\n}$/, ",\r\n}") };
  for (const format of formats) {
    const text = examples[format];
    const doc = document(text, format);
    // Parsed values use null-prototype records. These examples contain only
    // safe integers, strings and containers so a JSON round trip is lossless.
    assert.deepEqual(JSON.parse(JSON.stringify(doc.value)), settings);
    const at = (path: Path, token: string, kind: string, index: number) => {
      const origin = doc.origin(path);
      assert.equal(origin?.kind, kind);
      assert(index >= 0);
      assert.deepEqual(origin?.value, { start: index, end: index + token.length });
    };
    const bench = settings["codex-bench"] as Record<string, unknown>;
    const runs = String(bench.runs);
    at(["codex-bench", "runs"], runs, "integer", text.lastIndexOf(runs));
    const key = format === "toml" ? "runs" : '"runs"';
    const start = text.indexOf(key);
    assert.deepEqual(doc.origin(["codex-bench", "runs"])?.key, { start, end: start + key.length });
    if (Array.isArray(bench.case)) {
      let next = 0;
      for (const [i, pair] of bench.case.entries()) {
        const token = JSON.stringify(pair);
        const index = text.indexOf(token, next);
        at(["codex-bench", "case", i], token, "string", index);
        next = index + token.length;
      }
    }
  }
}

export function checkExamples() {
  equivalent(
    `[cli]
color-theme = "auto"
[interactive]
codex-model = "model-a"
codex-speed = "fast"
codex-reasoning-effort = "low"
codex-timeout = "60s"
session-retention = "Archive"
[rename.batch]
codex-timeout = "90s"
[codex-bench]
codex-model = ["model-a", "model-b"]
codex-speed = ["standard", "fast"]
codex-reasoning-effort = "medium"
runs = 1`,
    {
      cli: { "color-theme": "auto" },
      interactive: {
        "codex-model": "model-a",
        "codex-speed": "fast",
        "codex-reasoning-effort": "low",
        "codex-timeout": "60s",
        "session-retention": "Archive",
      },
      rename: { batch: { "codex-timeout": "90s" } },
      "codex-bench": {
        "codex-model": ["model-a", "model-b"],
        "codex-speed": ["standard", "fast"],
        "codex-reasoning-effort": "medium",
        runs: 1,
      },
    },
  );
  equivalent(
    `[codex-bench]
case = ["Model-A=Inherit", "Model-B=FAST", "Model-A=Inherit"]
codex-reasoning-effort = "High"
runs = 3`,
    {
      "codex-bench": {
        case: ["Model-A=Inherit", "Model-B=FAST", "Model-A=Inherit"],
        "codex-reasoning-effort": "High",
        runs: 3,
      },
    },
  );
  for (const format of formats) {
    const toml = format === "toml";
    const text = toml ? "[codex-bench]\nruns=3e0" : '{"codex-bench":{"runs":3e0}}';
    assert.equal(document(text, format).origin(["codex-bench", "runs"])?.kind, "float");
    const duplicate = toml ? 'runs=1\n"\\u0072uns"=2' : '{"runs":1,"\\u0072uns":2}';
    const result = parseStructuredData(duplicate, format);
    assert(!result.ok && result.diagnostic.code === "duplicate");
    const { firstDefinition, at } = result.diagnostic;
    assert.equal(
      duplicate.slice(firstDefinition.start, firstDefinition.end),
      toml ? "runs" : '"runs"',
    );
    assert.equal(duplicate.slice(at.start, at.end), '"\\u0072uns"');
  }
  assert.equal(
    document("[codex-bench]\nruns=2000-02-29", "toml").origin(["codex-bench", "runs"])?.kind,
    "local-date",
  );
}

export function checkLexemes() {
  for (const raw of [
    "+inf",
    "-inf",
    "+nan",
    "-nan",
    "+0.0",
    "+3.14",
    "-0.0",
    "1_000.0",
    "1979-05-27T07:32:00.123456789-07:00",
    "1990-12-31T23:59:60Z",
    "1990-12-31T15:59:60-08:00",
  ]) {
    const kind = raw.includes("T") ? "offset-date-time" : "float";
    const result = document("v=" + raw, "toml");
    assert.deepEqual((result.value as Record<string, unknown>).v, { kind, raw });
    assert.deepEqual(result.origin(["v"])?.value, { start: 2, end: 2 + raw.length });
  }
  const text = "// note\r{}";
  const span = document(text, "jsonc").origin([])?.value;
  assert(span);
  assert.deepEqual(createPositionLookup(text)(span.start), { line: 2, column: 1 });
  assert.deepEqual(decodeStructuredData(Buffer.from("\ufeff\ufeff{}")), {
    ok: false,
    code: "repeated-bom",
  });
}
