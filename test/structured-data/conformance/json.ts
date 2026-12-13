import assert from "node:assert/strict";
import { isUtf8 } from "node:buffer";
import { decodeStructuredData, parseStructuredData } from "../../../src/structured-data";
import { inputs, inventory } from "../fixtures";

const duplicates = new Set([
  "y_object_duplicated_key.json",
  "y_object_duplicated_key_and_value.json",
]);

const deep = new Map([
  ["n_structure_100000_opening_arrays.json", "[[["],
  ["n_structure_open_array_object.json", '[{"":[{"":'],
]);

export function checkJson(directory?: URL) {
  // Allow the valid 500-array example. Two incomplete inputs exceed even this
  // budget, so check their grammar separately with shorter versions.
  const limits = { depth: 512, numericTokenLength: 10000, nodes: 100000 };
  const totals = {
    y: { accepted: 0, duplicate: 0 },
    n: { decode: 0, syntax: 0, depth: 0 },
    i: { accepted: 0, decode: 0 },
  };
  for (const { path, data } of inputs(inventory("json", directory))) {
    const name = path.slice("test_parsing/".length);
    const category = name[0];
    assert(category === "y" || category === "n" || category === "i", path);
    const decoded = decodeStructuredData(data);
    if (!isUtf8(data)) {
      assert(category !== "y", path);
      const code =
        name === "i_string_UTF-16LE_with_BOM.json" ? "unsupported-encoding" : "invalid-utf8";
      assert.deepEqual(decoded, { ok: false, code }, path);
      totals[category].decode++;
      continue;
    }
    assert(decoded.ok, path);
    const doc = parseStructuredData(decoded.text, "json", limits);
    if (duplicates.has(name)) {
      assert(!doc.ok && doc.diagnostic.code === "duplicate", path);
      totals.y.duplicate++;
    } else if (category === "n") {
      assert(!doc.ok, path);
      const sample = deep.get(name);
      if (sample) {
        assert(doc.diagnostic.code === "limit" && doc.diagnostic.limit === "depth", path);
        assert(decoded.text.startsWith(sample), path);
        const small = parseStructuredData(sample, "json", limits);
        assert(!small.ok && small.diagnostic.code === "syntax", path);
        totals.n.depth++;
      } else {
        assert.equal(doc.diagnostic.code, "syntax", path);
        totals.n.syntax++;
      }
    } else {
      // Valid UTF-8 in the implementation-defined group includes escaped
      // surrogates, large numbers, a single BOM and a deeply nested array.
      assert(doc.ok, path);
      totals[category].accepted++;
    }
  }
  assert.deepEqual(totals, {
    y: { accepted: 93, duplicate: 2 },
    n: { decode: 12, syntax: 174, depth: 2 },
    i: { accepted: 22, decode: 13 },
  });
  return totals;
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
