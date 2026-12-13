import assert from "node:assert/strict";
import {
  decodeStructuredData,
  parseStructuredData,
  type Path,
  type Result,
} from "../../../src/structured-data";
import { inputs, inventory, sha256 } from "../fixtures";

// SHA-256 of the pinned upstream manifest with "tests/" prefixed, sorted
// lexically and joined by LF. Independent of the inventory's row encoding.
const manifest = "19d396c98fb4effe991fd23f8ee4e0e27e59b737fc93abd8e9ecf0c0499cfcee";
const limits = { depth: 512, numericTokenLength: 10000, nodes: 100000 };
const labels = {
  "offset-date-time": "datetime",
  "local-date-time": "datetime-local",
  "local-date": "date-local",
  "local-time": "time-local",
  boolean: "bool",
  integer: "integer",
  string: "string",
  float: "float",
};

function canonicalTime(raw: string) {
  // The corpus fills in seconds and compares fractional seconds to milliseconds.
  return raw
    .toUpperCase()
    .replace(" ", "T")
    .replace(/^((?:\d{4}-\d\d-\d\dT)?\d\d:\d\d)(?!:)/, "$1:00")
    .replace(/\.(\d+)/, (_, digits: string) => "." + digits.padEnd(3, "0").slice(0, 3))
    .replace(/[+-]00:00$/, "Z");
}

function float(raw: string) {
  if (/^[+-]?nan$/.test(raw)) return NaN;
  if (/^[+-]?inf$/.test(raw)) return raw.startsWith("-") ? -Infinity : Infinity;
  const n = Number(raw.replaceAll("_", ""));
  assert(Number.isFinite(n), raw);
  return n;
}

type Document = Extract<Result, { ok: true }>;

function compare(doc: Document, text: string, path: Path, value: unknown, expected: unknown) {
  const origin = doc.origin(path);
  assert(origin);
  if (origin.kind === "array") {
    assert(Array.isArray(value) && Array.isArray(expected));
    assert.equal(value.length, expected.length);
    for (const [i, child] of value.entries()) compare(doc, text, [...path, i], child, expected[i]);
    return;
  }
  assert(expected && typeof expected === "object" && !Array.isArray(expected));
  const target = expected as Record<string, unknown>;
  if (origin.kind === "object") {
    assert(value && typeof value === "object");
    assert.equal(Object.getPrototypeOf(value), null);
    assert.deepEqual(Object.keys(value).sort(), Object.keys(target).sort());
    for (const [key, child] of Object.entries(value))
      compare(doc, text, [...path, key], child, target[key]);
    return;
  }
  assert(origin.kind !== "null");
  assert.equal(labels[origin.kind], target.type);
  assert(typeof target.value === "string");
  if (origin.kind === "integer") {
    const n = BigInt(target.value);
    assert.equal(value, Number.isSafeInteger(Number(n)) ? Number(n) : n);
  } else if (origin.kind === "string") assert.equal(value, target.value);
  else if (origin.kind === "boolean") assert.equal(value, target.value === "true");
  else {
    assert(origin.value);
    const raw = text.slice(origin.value.start, origin.value.end);
    assert.deepEqual(value, { kind: origin.kind, raw });
    if (origin.kind === "float") assert.equal(float(raw), float(target.value));
    else assert.equal(canonicalTime(raw), canonicalTime(target.value));
  }
}

export function checkToml(directory?: URL) {
  const entries = [...inputs(inventory("toml", directory))];
  const files = new Map(entries.map(({ path, data }) => [path, data]));
  assert.equal(files.size, entries.length);
  assert.equal(sha256(Buffer.from([...files.keys()].sort().join("\n"))), manifest);
  const totals = { valid: 0, decode: 0, grammar: 0 };
  for (const [path, bytes] of files) {
    if (!path.endsWith(".toml")) continue;
    const decoded = decodeStructuredData(bytes);
    if (path.startsWith("tests/invalid/")) {
      const encoding = path.match(/\/encoding\/(bad-.*|bom-not-at-start-\d+|utf16-bom)\.toml$/);
      if (encoding) {
        assert.deepEqual(
          decoded,
          {
            ok: false,
            code: encoding[1] === "utf16-bom" ? "unsupported-encoding" : "invalid-utf8",
          },
          path,
        );
        totals.decode++;
      } else {
        assert(decoded.ok, path);
        const result = parseStructuredData(decoded.text, "toml", limits);
        assert(!result.ok && result.diagnostic.code !== "limit", path);
        totals.grammar++;
      }
      continue;
    }
    assert(path.startsWith("tests/valid/") && decoded.ok, path);
    const expected = files.get(path.slice(0, -5) + ".json");
    assert(expected, path);
    const result = parseStructuredData(decoded.text, "toml", limits);
    assert(result.ok, path);
    try {
      compare(result, decoded.text, [], result.value, JSON.parse(expected.toString("utf8")));
    } catch (cause) {
      throw Error("TOML value mismatch in " + path, { cause });
    }
    totals.valid++;
  }
  assert.deepEqual(totals, { valid: 214, decode: 11, grammar: 456 });
  assert.equal(files.size, totals.valid * 2 + totals.decode + totals.grammar);
  return totals;
}
