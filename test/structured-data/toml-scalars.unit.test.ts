import { expect, test } from "bun:test";
import { readDocument } from "../../src/structured-data/document";
import { Reader } from "../../src/structured-data/reader";
import { keyPath } from "../../src/structured-data/toml/keys";
import { readScalar } from "../../src/structured-data/toml/scalars";
import { inputs, inventory } from "./fixtures";

function parse(text: string) {
  return readDocument(() => {
    const r = new Reader(text);
    const entry = readScalar(r);
    if (r.pos !== text.length) r.syntax();
    return entry;
  });
}

function value(text: string) {
  const result = parse(text);
  if (!result.ok) throw Error("Unexpected rejection: " + text);
  expect(result.origin([])?.value).toEqual({ start: 0, end: text.length });
  return result.value;
}

test("dotted key segments preserve quoting, empty names and escapes", () => {
  const r = new Reader(' abc-0 . "a.b" . \'\' . "\\u0061" = 1');
  const keys = [...keyPath(r)];
  expect(keys.map((k) => k.name)).toEqual(["abc-0", "a.b", "", "a"]);
  expect(keys.map((k) => r.text.slice(k.span.start, k.span.end))).toEqual([
    "abc-0",
    '"a.b"',
    "''",
    '"\\u0061"',
  ]);
  expect(r.peek()).toBe("=");
  expect([...keyPath(new Reader('"😀"'))][0]?.name).toBe("😀");
  for (const bad of ["a..b", "a.", ".b", "'''multi'''", "π", '"\ud800"', "'\udfff'"]) {
    expect(
      readDocument(() => {
        const input = new Reader(bad);
        Array.from(keyPath(input));
        if (input.pos !== bad.length) input.syntax();
        return { value: null, origin: { kind: "null" } };
      }),
    ).toMatchObject({ ok: false, diagnostic: { code: "syntax" } });
  }
});

test("four string forms, escapes, continuation and multiline delimiters", () => {
  expect(value('"😀"')).toBe("😀");
  for (const bad of ['"\ud800x"', "'\udfff'", '"""\ud800"""', "'''\udfff'''"]) {
    expect(parse(bad)).toMatchObject({ ok: false, diagnostic: { code: "syntax" } });
  }
  expect(value('"\\e\\xFF\\u03B4\\U0001F600"')).toBe("\x1bÿδ😀");
  expect(value("'\\u0041'")).toBe("\\u0041");
  expect(value('"""\r\na\\  \r\n  \n  b"""""')).toBe('ab""');
  expect(value("'''\n#text\\\r\nx''''")).toBe("#text\\\r\nx'");
  for (const bad of [
    '"\\uD800"',
    '"\\U00110000"',
    '"\\x1"',
    '"\\q"',
    '"\\  x"',
    '"x\ny"',
    "'x\x7f'",
    '"""x\ry"""',
    "'''open",
  ]) {
    expect(parse(bad).ok).toBe(false);
  }
});

test("native integer bases and tagged float spellings", () => {
  for (const [raw, n] of [
    ["+3", 3],
    ["-0", 0],
    ["1_000", 1000],
    ["0xDEAD_BEEF", 0xdeadbeef],
    ["0o755", 493],
    ["0b1_0", 2],
    ["-9_007_199_254_740_993", -9007199254740993n],
  ] as const)
    expect(value(raw)).toBe(n);
  for (const raw of ["-0.0", "+1e20", "3.0", "1.00_01e+4_0", "1e400", "-inf", "+nan", "nan"])
    expect(value(raw)).toEqual({ kind: "float", raw });
  for (const bad of [
    "01",
    "_1",
    "1_",
    "0XFF",
    "-0x1",
    "0b2",
    "0o8",
    ".2",
    "3.",
    "+1_e2",
    "00.0",
    "-NaN",
    "1e_1",
    "1e++1",
    "truefalse",
  ])
    expect(parse(bad).ok).toBe(false);
  expect(value("true")).toBe(true);
  expect(value("false")).toBe(false);
  expect(
    readDocument(() =>
      readScalar(new Reader("1_00", { depth: 1, nodes: 1, numericTokenLength: 3 })),
    ),
  ).toMatchObject({
    ok: false,
    diagnostic: { code: "limit", limit: "numericTokenLength" },
  });
});

test("calendar validation preserves precision, zone and leap second spelling", () => {
  for (const [kind, raw] of [
    ["local-date", "2000-02-29"],
    ["local-time", "23:59"],
    ["local-time", "00:00:00.123456789"],
    ["local-date-time", "1979-05-27 07:32"],
    ["offset-date-time", "1979-05-27t07:32z"],
    ["offset-date-time", "1990-12-31T23:59:60Z"],
    ["offset-date-time", "1990-12-31T15:59:60-08:00"],
    ["offset-date-time", "1991-01-01 00:59:60+01:00"],
    ["offset-date-time", "1979-05-27T07:32:00.123456789-07:00"],
  ] as const)
    expect(value(raw)).toEqual({ kind, raw });
  for (const bad of [
    "2100-02-29",
    "2000-00-01",
    "1979-05-27T07:32+24:00",
    "13:55Z",
    "01:02.1",
    "24:00",
    "12:60",
    "1990-12-31T23:59:61Z",
    "1990-12-31T12:00:60Z",
    "1991-12-31T23:59:60Z",
  ])
    expect(parse(bad).ok).toBe(false);
});

test("pinned scalar fixtures preserve values before document assembly", () => {
  const fixtures = new Map(
    Array.from(inputs(inventory("toml")), ({ path, data }) => [path, data.toString()]),
  );
  for (const name of [
    "integer/literals",
    "float/inf-and-nan",
    "datetime/no-seconds",
    "string/escape-esc",
  ]) {
    const lines = fixtures.get("tests/valid/" + name + ".toml")!.split("\n");
    const expected = JSON.parse(fixtures.get("tests/valid/" + name + ".json")!);
    const used = new Set<string>();
    for (const line of lines) {
      if (!line.trim() || line.startsWith("#")) continue;
      const [key, raw] = line.split("=").map((part) => part.trim());
      const result = parse(raw!);
      if (!result.ok) throw Error(name + " " + line);
      used.add(key!);
      const target = expected[key!];
      if (target.type === "integer") expect(String(result.value)).toBe(target.value);
      else if (target.type === "string") expect(result.value).toBe(target.value);
      else expect(result.value).toMatchObject({ raw });
    }
    expect(used.size).toBe(Object.keys(expected).length);
  }
});
