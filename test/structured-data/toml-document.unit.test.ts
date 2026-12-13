import { expect, test } from "bun:test";
import {
  createPositionLookup,
  decodeStructuredData,
  parseStructuredData,
  type ParserLimits,
  type Span,
} from "../../src/structured-data";

function parse(text: string, limits?: ParserLimits) {
  return parseStructuredData(text, "toml", limits);
}

function success(text: string) {
  const result = parse(text);
  if (!result.ok) throw Error("Unexpected failure at " + result.diagnostic.at.start);
  expect(result.origin([])).toEqual({ kind: "object", value: { start: 0, end: text.length } });
  expect(Object.getPrototypeOf(result.value)).toBeNull();
  return result;
}

test("the private entry point selects grammar without guessing from the input", () => {
  const json = '{"interactive":{"codex-speed":"fast"}}';
  const jsonc = '{"interactive":{/*note*/"codex-speed":"fast",}}';
  const standard = '[interactive]\ncodex-speed = "fast"';
  const inline = 'interactive = { codex-speed = "fast" }';
  const expected = success(standard).value;
  expect(success(inline).value).toEqual(expected);
  for (const [text, format] of [
    [json, "json"],
    [jsonc, "jsonc"],
    [standard, "toml"],
  ] as const) {
    const doc = parseStructuredData(text, format);
    if (!doc.ok) throw Error("Unexpected failure for " + format);
    expect(doc.value).toEqual(expected);
    const span = doc.origin(["interactive", "codex-speed"])?.value;
    expect(text.slice(span?.start, span?.end)).toBe('"fast"');
    expect(
      parseStructuredData(text, format, { depth: 1, nodes: 3, numericTokenLength: 1 }),
    ).toMatchObject({
      ok: false,
      diagnostic: { code: "limit", limit: "depth" },
    });
  }
  expect(parseStructuredData(jsonc, "json").ok).toBe(false);
  expect(parse(json).ok).toBe(false);
  expect(parseStructuredData(standard, "jsonc").ok).toBe(false);
});

test("statements require a line break or EOF, including after table headers", () => {
  for (const text of ["", "  ", "# comment", " \t#x\r\n \n"])
    expect(success(text).value).toEqual({});
  expect(success(' [ a . "b.c" ] # heading\r\n x = 1#tail').value).toEqual({
    a: { "b.c": { x: 1 } },
  });
  for (const text of [
    "[a]x=1",
    "a=1 b=2",
    "a=[][x]",
    "[x][y]",
    "[[a] ]",
    "[ [a]]",
    "[[a]",
    "[]",
    "[a..b]",
    "a=1,",
    "a=\n1",
    "[a]\r",
    "a=true\r#end",
    "#\udfff",
  ]) {
    expect(parse(text)).toMatchObject({ ok: false, diagnostic: { code: "syntax" } });
  }
  expect(parse("a=1\r")).toEqual({
    ok: false,
    diagnostic: { code: "syntax", at: { start: 3, end: 4 } },
  });
});

test("implicit parents can become explicit, while quoted segments remain distinct", () => {
  const text = '[a.b.c]\nx=1\n[a]\nb.y=2\n["a.b"]\nx=3\n[a.b.extra]\nz=4';
  const doc = success(text);
  expect(doc.value).toEqual({ a: { b: { c: { x: 1 }, y: 2, extra: { z: 4 } } }, "a.b": { x: 3 } });
  expect(doc.origin(["a"])?.key?.start).toBe(text.indexOf("[a]") + 1);
  expect(doc.origin(["a", "b"])?.key?.start).toBe(text.indexOf("b.y"));
  expect(doc.origin(["a.b"])?.key?.start).toBe(text.indexOf('"a.b"'));
  expect(doc.origin(["a", "b", "x"])).toBeUndefined();
  expect(success("a.b=1\n[a.c]\nd=2").value).toEqual({ a: { b: 1, c: { d: 2 } } });
});

test("nested table arrays attach children to the latest matching element", () => {
  const text = `[[fruit]]
name = "apple"
[[fruit.parts]]
id = 1
[[fruit.parts]]
id = 2
[fruit.parts.details]
color = "red"
[[fruit]]
name = "pear"
[[fruit.parts]]
id = 3
[fruit.parts.details]
color = "green"`;
  const doc = success(text);
  expect(doc.value).toEqual({
    fruit: [
      { name: "apple", parts: [{ id: 1 }, { id: 2, details: { color: "red" } }] },
      { name: "pear", parts: [{ id: 3, details: { color: "green" } }] },
    ],
  });
  expect(doc.origin(["fruit"])?.kind).toBe("array");
  expect(doc.origin(["fruit", 1])?.key?.start).toBe(text.lastIndexOf("[[fruit]]") + 2);
  expect(doc.origin(["fruit", 0, "parts", 1, "details", "color"])?.value?.start).toBe(
    text.indexOf('"red"'),
  );
  expect(doc.origin(["fruit", 1, "parts", 0, "details", "color"])?.value?.start).toBe(
    text.indexOf('"green"'),
  );
  expect(doc.origin(["fruit", 0, "parts", 0, "details"])).toBeUndefined();
  expect(success("[[a.b]]\nx=1\n[a]\ny=2").value).toEqual({ a: { b: [{ x: 1 }], y: 2 } });
});

test("conflict priority and both defining segments survive decoding and CRLF", () => {
  for (const [input, code, first, at] of [
    ["[a.b]\n[[a]]", "definition-conflict", [1, 2], [2, 3]],
    ["a = {}\n[a]", "definition-conflict", [1, 1], [2, 2]],
    ["[a.b]\n[a]\n[a]", "duplicate", [2, 2], [3, 2]],
    ["a.b=1\n[a]", "duplicate", [1, 1], [2, 2]],
    ["a={}\na={}", "duplicate", [1, 1], [2, 1]],
    ["[a.b.c]\n[[a.b]]", "definition-conflict", [1, 4], [2, 5]],
    ["[a.b.c]\n[a]\nb.k=2\n[a.b]", "duplicate", [3, 1], [4, 4]],
    ["x=0\n[x.y]", "definition-conflict", [1, 1], [2, 2]],
    ["a={b=1}\na.c=2", "definition-conflict", [1, 1], [2, 1]],
    ["a=[{}]\n[[a]]", "definition-conflict", [1, 1], [2, 3]],
    ["[[a.b]]\n[[a]]", "definition-conflict", [1, 3], [2, 3]],
    ["[[a]]\n[a]", "definition-conflict", [1, 3], [2, 2]],
    ["[[a.b]]\n[a]\nb.x=1", "definition-conflict", [1, 5], [3, 1]],
    ["[a.b]\n[a]\nb.x=1", "definition-conflict", [1, 4], [3, 1]],
  ] as const) {
    const decoded = decodeStructuredData(
      new TextEncoder().encode("\ufeff" + input.replaceAll("\n", "\r\n")),
    );
    if (!decoded.ok) throw Error("Unexpected decode failure");
    const result = parse(decoded.text);
    if (result.ok || !("firstDefinition" in result.diagnostic))
      throw Error("Unexpected result for " + input);
    const lookup = createPositionLookup(decoded.text);
    const position = (s: Span) => {
      expect(s.end - s.start).toBe(1);
      const { line, column } = lookup(s.start);
      return [line, column] as const;
    };
    expect(result.diagnostic.code).toBe(code);
    expect(position(result.diagnostic.at)).toEqual(at);
    expect(position(result.diagnostic.firstDefinition)).toEqual(first);
    expect(Object.keys(result).sort()).toEqual(["diagnostic", "ok"]);
  }
});

test("duplicate headers compare decoded keys and report complete quoted tokens", () => {
  const text = '["a.b"]\n["a\\u002eb"]';
  expect(parse(text)).toEqual({
    ok: false,
    diagnostic: {
      code: "duplicate",
      firstDefinition: { start: 1, end: 6 },
      at: { start: 9, end: text.length - 1 },
    },
  });
  expect(
    success("[__proto__.constructor]\nx=1").origin(["__proto__", "constructor", "x"])?.kind,
  ).toBe("integer");
});

test("implicit tables, promotion and array elements consume exact budgets", () => {
  const limits = { depth: 4, nodes: 5, numericTokenLength: 1 };
  const text = "[[a.b]]\n[[a.b]]\n[a]";
  expect(parse(text, limits).ok).toBe(true); // root, a, b and two elements
  for (const [limit, start] of [
    ["depth", text.indexOf("b")],
    ["nodes", text.lastIndexOf("b")],
  ] as const) {
    const maximum = limits[limit] - 1;
    expect(parse(text, { ...limits, [limit]: maximum })).toEqual({
      ok: false,
      diagnostic: {
        code: "limit",
        limit,
        maximum,
        at: { start, end: start + 1 },
      },
    });
  }
  expect(parse("[a.b]\n[a]", { ...limits, nodes: 3 }).ok).toBe(true);
  expect(parse("[[a]]\nb.c=[]", limits)).toMatchObject({
    ok: false,
    diagnostic: { code: "limit", limit: "depth" },
  });
  expect(parse("a.".repeat(12000) + "z=1", limits)).toMatchObject({
    ok: false,
    diagnostic: { code: "limit", limit: "depth", at: { start: 6, end: 7 } },
  });
});
