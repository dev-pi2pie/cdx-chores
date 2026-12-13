import { expect, test } from "bun:test";
import { readDocument } from "../../src/structured-data/document";
import { Reader } from "../../src/structured-data/reader";
import { Tables } from "../../src/structured-data/toml/tables";
import { readValue } from "../../src/structured-data/toml/values";
import type { ParserLimits, Span } from "../../src/structured-data/types";

function parse(text: string, limits?: ParserLimits) {
  return readDocument(() => {
    const r = new Reader(text, limits);
    const entry = readValue(r, new Tables(), 0);
    if (r.pos !== text.length) r.syntax();
    return entry;
  });
}

function success(text: string) {
  const result = parse(text);
  if (!result.ok) throw Error("Unexpected rejection at " + result.diagnostic.at.start);
  expect(result.origin([])?.value).toEqual({ start: 0, end: text.length });
  return result;
}

test("a value ends before statement trivia and the next assignment", () => {
  for (const value of ["[1]", "{ x = [1,], }", "3", '"#text"', "1979-05-27 07:32"]) {
    for (const tail of [" # tail\r\nnext = 2", "\nnext = 2", "#tail"]) {
      const r = new Reader(value + tail);
      const entry = readValue(r, new Tables(), 0);
      expect(entry.origin.value).toEqual({ start: 0, end: value.length });
      expect(r.pos).toBe(value.length);
      expect(r.text.slice(r.pos)).toBe(tail);
    }
  }
});

test("mixed arrays preserve order, repeated values and indexed spans", () => {
  const text = '[ # 😀\r\n [], {}, 1, 1, [true, "#", 12:02,], # end\n]';
  const doc = success(text);
  expect(doc.value).toEqual([[], {}, 1, 1, [true, "#", { kind: "local-time", raw: "12:02" }]]);
  expect(doc.origin([2])?.value?.start).toBe(text.indexOf("1,"));
  expect(doc.origin([3])?.value?.start).toBe(text.indexOf("1, ["));
  expect(doc.origin([4, 2])?.kind).toBe("local-time");
  expect(doc.origin(["4", 2])).toBeUndefined();
});

test("multiline inline tables preserve key segments and nested values", () => {
  const text = `{
    # leading
    a.b = [ { "c.d" = 3, }, { # empty
    } ] # before comma
    , a.c = "x", "a.b" = 2, __proto__.constructor = true,
  }`;
  const doc = success(text);
  const slice = (s?: Span) => s && text.slice(s.start, s.end);
  expect(Object.getPrototypeOf(doc.value)).toBeNull();
  expect(doc.origin(["__proto__", "constructor"])?.kind).toBe("boolean");
  expect(slice(doc.origin(["a", "b", 0, "c.d"])?.key)).toBe('"c.d"');
  expect(slice(doc.origin(["a", "b", 0])?.value)).toBe('{ "c.d" = 3, }');
  expect(slice(doc.origin(["a", "b", 0, "c.d"])?.value)).toBe("3");
  expect(slice(doc.origin(["a.b"])?.value)).toBe("2");
  expect(doc.origin(["a"])?.value).toBeUndefined();
  expect(slice(doc.origin(["a"])?.key)).toBe("a");
});

test("separators, comments, whitespace and delimiters follow TOML grammar", () => {
  for (const bad of [
    "[,]",
    "[1,,]",
    "[1 2]",
    "[1\n2]",
    "[[1]}",
    "[{]",
    "[1,#end]",
    "[1,\r2]",
    "{,}",
    "{x=1,,}",
    "{a=1 b=2}",
    "{x=\n1}",
    "{a\n.b=1}",
    "{x=1\nb=2}",
    "{ x=1 ]",
    "{a=1,",
    "[#\u007f\n]",
    "[#bad\r]",
    "{#\ud800\n}",
    "[/*comment*/1]",
  ]) {
    expect(parse(bad)).toMatchObject({ ok: false, diagnostic: { code: "syntax" } });
  }
  expect(parse("[#abc\r]")).toEqual({
    ok: false,
    diagnostic: { code: "syntax", at: { start: 5, end: 6 } },
  });
});

test("decoded duplicates and attempts to extend closed values report both segments", () => {
  for (const [text, code, first, second] of [
    ['{a=1, "\\u0061"=2}', "duplicate", "a", '"\\u0061"'],
    ["{a.x=1,a.x=2}", "duplicate", "x", "x"],
    ["{a.b=1,a=2}", "duplicate", "a", "a"],
    ["{a={},a.b=2}", "definition-conflict", "a", "a"],
    ["{a.b=[],a.b.c=1}", "definition-conflict", "b", "b"],
    ["{x=3,x.y=2}", "definition-conflict", "x", "x"],
  ] as const) {
    const left = text.indexOf(first),
      right = text.lastIndexOf(second);
    expect(parse(text)).toEqual({
      ok: false,
      diagnostic: {
        code,
        firstDefinition: { start: left, end: left + first.length },
        at: { start: right, end: right + second.length },
      },
    });
  }
  expect(success("[{x=1},{x=2}]").value).toEqual([{ x: 1 }, { x: 2 }]);
});

test("dotted parents and mixed containers are charged once at their actual depth", () => {
  const text = "{a.x=[{b=1}],a.y=2}";
  const limits = { depth: 4, nodes: 6, numericTokenLength: 1 };
  expect(parse(text, limits).ok).toBe(true);
  for (const [limit, start] of [
    ["depth", text.indexOf("{b")],
    ["nodes", text.indexOf("2")],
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
  const depth = 12000;
  expect(parse("[".repeat(depth) + "]".repeat(depth), { ...limits, depth, nodes: depth }).ok).toBe(
    true,
  );
});
