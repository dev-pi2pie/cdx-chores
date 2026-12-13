import { describe, expect, test } from "bun:test";
import { createPositionLookup, decodeStructuredData } from "../../src/structured-data";
import { Budget, append, attach, fail, readDocument } from "../../src/structured-data/document";

describe("source decoding", () => {
  test("removes exactly one leading BOM and preserves all other text", () => {
    const text = '"value\ufeff"\r\n';
    for (const prefix of ["", "\ufeff"]) {
      expect(decodeStructuredData(new TextEncoder().encode(prefix + text))).toEqual({
        ok: true,
        text,
      });
    }
    expect(decodeStructuredData(new TextEncoder().encode("\ufeff\ufeff"))).toEqual({
      ok: false,
      code: "repeated-bom",
    });
  });
  test("decoding diagnostics contain only codes", () => {
    for (const bytes of [
      [255, 254],
      [254, 255],
      [0, 0, 254, 255],
      [255, 254, 0, 0],
    ]) {
      expect(decodeStructuredData(Uint8Array.from(bytes))).toEqual({
        ok: false,
        code: "unsupported-encoding",
      });
    }
    expect(decodeStructuredData(Uint8Array.of(0x61, 0xc0, 0x80))).toEqual({
      ok: false,
      code: "invalid-utf8",
    });
  });
  test("positions count code units, CRLF, CR, LF and EOF after decoding", () => {
    const d = decodeStructuredData(new TextEncoder().encode("\ufeffA😀\r\nB\rC\n"));
    if (!d.ok) throw Error(d.code);
    const lookup = createPositionLookup(d.text);
    expect([0, 3, 5, 7, 9].map(lookup)).toEqual([
      { line: 1, column: 1 },
      { line: 1, column: 4 },
      { line: 2, column: 1 },
      { line: 3, column: 1 },
      { line: 4, column: 1 },
    ]);
    expect(createPositionLookup("")(0)).toEqual({ line: 1, column: 1 });
    for (const offset of [-1, 1.5, 10]) expect(() => lookup(offset)).toThrow(RangeError);
  });
});

const at = { start: 0, end: 1 };
test("origins use typed segments, preserve literal dots and ignore inherited names", () => {
  const budget = new Budget();
  const root = budget.container("object", 1, at);
  const list = budget.container("array", 2, at);
  const obj = budget.container("object", 3, at);
  obj.origin.value = at;
  append(list, obj);
  append(list, { value: 42, origin: { kind: "integer" } });
  attach(root, "1", { value: "member", origin: { kind: "string" } });
  attach(root, "a.b", list);
  attach(root, "__proto__", { value: false, origin: { kind: "boolean" } });
  const result = readDocument(() => root);
  if (!result.ok) throw Error(result.diagnostic.code);
  expect(Object.getPrototypeOf(root.value)).toBeNull();
  expect(Object.hasOwn(root.value, "__proto__")).toBe(true);
  expect(result.origin([])?.kind).toBe("object");
  expect(result.origin(["a.b", 0])?.value).toEqual(at);
  expect(list.value).toEqual([obj.value, 42]);
  expect(result.origin(["a.b", 1])?.kind).toBe("integer");
  expect(result.value).toMatchObject({ "1": "member" });
  expect(result.origin(["1"])?.kind).toBe("string");
  expect(result.origin([1])).toBeUndefined();
  expect(() => attach(list, "0", obj)).toThrow(TypeError);
  expect(() => append(root, obj)).toThrow(TypeError);
  expect(result.origin(["a.b", "0"])).toBeUndefined();
  expect(result.origin(["a", "b"])).toBeUndefined();
  expect(result.origin(["constructor"])).toBeUndefined();
});
test("a fatal diagnostic drops partial values and preserves both key spans", () => {
  const firstDefinition = { start: 1, end: 2 };
  const diagnostic = {
    code: "definition-conflict" as const,
    firstDefinition,
    at: { start: 8, end: 9 },
  };
  const position = createPositionLookup("[a.b]\n[[a]]");
  const result = readDocument(() => fail(diagnostic));
  expect(result).toEqual({ ok: false, diagnostic });
  expect(position(firstDefinition.start)).toEqual({ line: 1, column: 2 });
  expect(position(diagnostic.at.start)).toEqual({ line: 2, column: 3 });
  expect(() =>
    readDocument(() => {
      throw Error("unexpected");
    }),
  ).toThrow("unexpected");
});
test("check inclusive budgets independently before constructing values", () => {
  for (const limit of ["depth", "numericTokenLength", "nodes"] as const) {
    const budget = new Budget({ depth: 1, numericTokenLength: 1, nodes: 1 });
    const result = readDocument(() => {
      const root = budget.container("object", 1, at);
      budget.numeric(at);
      if (limit === "depth") budget.container("array", 2, at);
      if (limit === "nodes") budget.node(at);
      if (limit === "numericTokenLength") budget.numeric({ start: 0, end: 2 });
      return root;
    });
    expect(result).toEqual({
      ok: false,
      diagnostic: {
        code: "limit",
        limit,
        maximum: 1,
        at: limit === "numericTokenLength" ? { start: 0, end: 2 } : at,
      },
    });
  }
});
