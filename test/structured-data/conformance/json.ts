import assert from "node:assert/strict";
import { decodeStructuredData, parseStructuredData } from "../../../src/structured-data";

export function checkJson() {
  const text = '{"batch":[9007199254741017,-4.50E+02,"\\uD83C\\uDF31",null]}';
  const result = parseStructuredData(text, "json");
  assert(result.ok);
  assert.equal(Object.getPrototypeOf(result.value), null);
  assert.deepEqual((result.value as Record<string, unknown>).batch, [
    9007199254741017n,
    { kind: "float", raw: "-4.50E+02" },
    "🌱",
    null,
  ]);
  const span = result.origin(["batch", 1])?.value;
  assert(span);
  assert.equal(text.slice(span.start, span.end), "-4.50E+02");

  const truncated = Buffer.concat([Buffer.from('{"label":"'), Buffer.from([0xf0, 0x9f, 0x8c])]);
  assert.deepEqual(decodeStructuredData(truncated), { ok: false, code: "invalid-utf8" });
  const limits = { depth: 3, nodes: 16, numericTokenLength: 8 };
  for (const [input, code] of [
    ['{"batch":[[4e+]]}', "syntax"],
    ['{"batch":[[[4e+]]]}', "limit"],
  ] as const) {
    const rejected = parseStructuredData(input, "json", limits);
    assert(!rejected.ok);
    assert.equal(rejected.diagnostic.code, code);
    if (rejected.diagnostic.code === "limit") assert.equal(rejected.diagnostic.limit, "depth");
  }
}

export function checkJsonc() {
  for (const [text, expected, path, token] of [
    ["// note\r{}", {}, [], "{}"],
    ["/*head*/[1,]", [1], [0], "1"],
    ['{"x"/*key*/: "https://x",}', { x: "https://x" }, ["x"], '"https://x"'],
    ["[1,//comment\r2]", [1, 2], [1], "2"],
  ] as const) {
    const result = parseStructuredData(text, "jsonc");
    assert(result.ok, text);
    assert.deepEqual(JSON.parse(JSON.stringify(result.value)), expected, text);
    const start = text.indexOf(token);
    assert(start >= 0);
    assert.deepEqual(result.origin(path)?.value, { start, end: start + token.length }, text);
    assert(!parseStructuredData(text, "json").ok, text);
  }
  for (const text of ["/*", "[,]", "[1,,]", '{"x":/*value*/}', "t/*x*/rue", "1/*x*/2", "[] /*"]) {
    const result = parseStructuredData(text, "jsonc");
    assert(!result.ok && result.diagnostic.code === "syntax", text);
  }
}
