import { expect, test } from "bun:test";
import { createPositionLookup, decodeStructuredData } from "../../src/structured-data";
import { parseJson } from "../../src/structured-data/json";
import { inputs, inventory } from "./fixtures";

function valid(text: string, format: "json" | "jsonc" = "json") {
  const result = parseJson(text, format);
  if (!result.ok) throw Error(JSON.stringify(result.diagnostic));
  return result;
}

test("scalar roots, nested values and decoded string keys preserve spans", () => {
  for (const text of ["null", "true", "false", "-0", "10", '"\\u0061\\n"', "[]", "{}"]) {
    expect(valid(text).value).toEqual(JSON.parse(text));
  }
  const text = ' {"a.b":[{}, {"\\u0061":"\\uD83D\\uDE00"}],"__proto__":42,"constructor":1} ';
  const parsed = valid(text);
  const token = parsed.origin(["a.b", 1, "a"])!;
  expect(text.slice(token.key!.start, token.key!.end)).toBe('"\\u0061"');
  expect(text.slice(token.value!.start, token.value!.end)).toBe('"\\uD83D\\uDE00"');
  expect(parsed.origin(["a", "b"])).toBeUndefined();
  expect(Object.getPrototypeOf(parsed.value)).toBeNull();
  expect(parsed.value).toEqual(JSON.parse(text));
});

test("duplicate detection happens before assignment and stays local to an object", () => {
  for (const format of ["json", "jsonc"] as const) {
    const failure = parseJson('{"runs":1,"r\\u0075ns":2}', format);
    expect(failure).toEqual({
      ok: false,
      diagnostic: {
        code: "duplicate",
        firstDefinition: { start: 1, end: 7 },
        at: { start: 10, end: 21 },
      },
    });
    expect(valid('[{"x":1},{"x":1}]', format).origin([1, "x"])?.kind).toBe("integer");
  }
});

test("numeric types are independent of JS rounding and tag-like keys", () => {
  const obj = valid(
    '[9007199254740993,-9007199254740991,3.0,1.000000000000000001,1e400,-1E-400,{"kind":"float","raw":"3.0"}]',
  );
  expect(obj.value).toEqual([
    9007199254740993n,
    -9007199254740991,
    ...["3.0", "1.000000000000000001", "1e400", "-1E-400"].map((raw) => ({ kind: "float", raw })),
    { kind: "float", raw: "3.0" },
  ]);
  expect(obj.origin([2])?.kind).toBe("float");
  expect(obj.origin([2, "raw"])).toBeUndefined();
  expect(obj.origin([6])?.kind).toBe("object");
  expect(obj.origin([6, "raw"])?.kind).toBe("string");
});

test("JSONC extensions are restricted to separators and whitespace", () => {
  for (const text of ["//hi\r42", "/*x*/{}", "[0,]", '{"x":1,}', "[/*a*/true, // b\n]"]) {
    expect(parseJson(text, "json").ok).toBe(false);
    expect(parseJson(text, "jsonc").ok).toBe(true);
  }
  const text = '//hi\r{"url":/*a*/"https://x/*b*/",}';
  const parsed = valid(text, "jsonc");
  expect(parsed.value).toEqual({ url: "https://x/*b*/" });
  expect(createPositionLookup(text)(parsed.origin([])!.value!.start)).toEqual({
    line: 2,
    column: 1,
  });
  expect(parsed.origin(["url"])?.key).toEqual({ start: 6, end: 11 });
});

test("both modes reject incomplete or surplus tokens and report only safe diagnostics", () => {
  for (const text of [
    "",
    "01",
    "-",
    "1e",
    "1.",
    "+1",
    "NaN",
    "Infinity",
    "0x3",
    "true false",
    "1/*x*/2",
    "/*never",
    "//empty",
    "[,]",
    "[1,,]",
    "[1 2]",
    "{,}",
    "{x:0}",
    '{"x":}',
    '"a\nb"',
    '"\\q"',
    '"\\u0xx0"',
    '"secret\\',
    "[}",
  ]) {
    for (const format of ["json", "jsonc"] as const) {
      const result = parseJson(text, format);
      if (result.ok) throw Error("unexpected success: " + text);
      expect(result.diagnostic.code).toBe("syntax");
      expect(result.diagnostic.at.end).toBeLessThanOrEqual(text.length);
      expect(JSON.stringify(result)).not.toContain("secret");
    }
  }
});
test("limits fail before conversion or deep construction", () => {
  const limits = { depth: 2, nodes: 4, numericTokenLength: 3 };
  expect(parseJson("[[100],0]", "json", limits).ok).toBe(true);
  for (const [input, limit] of [
    ["[".repeat(100000), "depth"],
    ["[1,2,3,4]", "nodes"],
    ["1e98", "numericTokenLength"],
  ] as const) {
    expect(parseJson(input, "json", limits)).toMatchObject({
      ok: false,
      diagnostic: { code: "limit", limit },
    });
  }
});

test("pinned JSON scalar and string samples exercise the strict reader", () => {
  const cases = [...inputs(inventory("json"))].filter(({ path }) =>
    /\/[yn]_(number|string)_/.test(path),
  );
  expect(cases.length).toBeGreaterThan(50);
  for (const { path, data } of cases) {
    const decoded = decodeStructuredData(data);
    const expected = path.startsWith("test_parsing/y_");
    if ((decoded.ok && parseJson(decoded.text, "json").ok) !== expected) throw Error(path);
  }
});
