import { expect, test } from "bun:test";
import { parseStructuredData, type Format } from "../../../src/structured-data";
import { validateFile } from "../../../src/cli/configuration/validation";
import { countWorkload } from "../../../src/cli/configuration/workload";

test("workload counts guard the matrix product, measured product and total before expansion", () => {
  const max = Number.MAX_SAFE_INTEGER;
  expect(countWorkload({ models: 2, speeds: 3 }, 4)).toEqual({
    pairs: 6,
    warmups: 6,
    measured: 24,
    total: 30,
  });
  expect(countWorkload({ models: max, speeds: 2 }, 1)).toBeUndefined();
  expect(countWorkload({ cases: 2 }, max)).toBeUndefined();
  expect(countWorkload({ cases: 1 }, max - 1)?.total).toBe(max);
  expect(countWorkload({ cases: 1 }, max)).toBeUndefined();
});

function validate(text: string, format: Format = "json") {
  return validateFile({
    source: "user",
    alias: "~/settings." + format,
    format,
    text,
    result: parseStructuredData(text, format),
  });
}

test.each(["json", "jsonc"] as const)(
  "%s accepts only nonblank root schema strings as metadata",
  (format) => {
    const prefs = '"cli":{"codex-speed":"FAST"}';
    const comment = format === "jsonc" ? "// editor hint\n" : "";
    const valid = validate(comment + '{"$schema":"./local.json",' + prefs + "}", format);
    expect(valid.issues).toEqual([]);
    expect(valid.values).toEqual(validate("{" + prefs + "}", format).values);
    for (const value of [" \t", { secret: "private" }]) {
      const { issues } = validate(JSON.stringify({ $schema: value }), format);
      expect(issues).toMatchObject([
        {
          code: "metadata",
          scope: "file",
          keys: ["$schema"],
          locations: [{ line: 1, column: 12 }],
        },
      ]);
      expect(JSON.stringify(issues)).not.toContain("private");
    }
    expect(validate('{"interactive":{"$schema":"nested"}}', format).issues).toMatchObject([
      { code: "unknown", scope: "command", section: "interactive" },
    ]);
    expect(validate('{"$schema":"a","$schema":"b"}', format).issues[0]?.code).toBe("duplicate");
  },
);

test("TOML schema directives preserve positions and quoted metadata remains unknown", () => {
  const directive = "#:schema ./schema.json\n";
  const data = '[cli]\ncodex-speed="fast"';
  expect(validate(directive + data, "toml").values).toEqual(validate(data, "toml").values);
  expect(validate(directive + '[cli]\ncodex-speed="wrong"', "toml").issues).toMatchObject([
    { code: "invalid", locations: [{ line: 3, column: 13 }] },
  ]);
  expect(validate('"$schema"="hidden"', "toml").issues).toMatchObject([
    { code: "unknown-section", scope: "file", keys: ["$schema"] },
  ]);
});

test("former command sections and inherited names are rejected as unknown keys", () => {
  for (const text of [
    '{"rename.batch":{}}',
    '{"data":{"query.codex":{}}}',
    '{"rename":{"other":{}}}',
    '{"__proto__":{}}',
    '{"batch-rename":{}}',
  ]) {
    expect(validate(text).issues).toMatchObject([{ code: "unknown-section", scope: "file" }]);
  }
  expect(validate('"rename.batch" = {}', "toml").issues[0]?.scope).toBe("file");
  expect(validate('[rename.batch]\nsession-retention="delete"', "toml").issues).toMatchObject([
    { code: "unknown-section", scope: "file", keys: ["rename"] },
  ]);
  expect(validate('{"md":{"pdf-project":{"codex":{}}},}', "jsonc").issues[0]?.scope).toBe("file");
  expect(validate('{"cli":{"constructor":"invalid"}}').issues).toMatchObject([
    { code: "unknown", scope: "global", section: "cli", keys: ["constructor"] },
  ]);
  expect(validate("null").issues).toMatchObject([{ code: "root", scope: "file" }]);
});

test("option diagnostics use decoded UTF-16 positions, including the invalid list item", () => {
  const { issues } = validate('[codex-bench]\r\ncase = ["😀=fast", "private"]\r\nruns = 0', "toml");
  expect(issues).toMatchObject([
    { code: "invalid", keys: ["case"], locations: [{ line: 2, column: 20 }] },
    { code: "invalid", keys: ["runs"], locations: [{ line: 3, column: 8 }] },
  ]);
  expect(JSON.stringify(issues)).not.toContain("private");
});

test("resource issues name the limit and omit positions before parsing", () => {
  const file = { source: "project", alias: "./cdx-chores.json" } as const;
  for (const failure of [
    { code: "bytes", maximum: 16 },
    { ok: false, code: "invalid-utf8" },
  ] as const) {
    const { issues } = validateFile({ ...file, failure });
    expect(issues[0]).not.toHaveProperty("locations");
    if (failure.code === "bytes") expect(issues[0]).toMatchObject({ limit: "bytes", maximum: 16 });
  }
  const text = "[[]]";
  const result = parseStructuredData(text, "json", { depth: 1, nodes: 10, numericTokenLength: 5 });
  expect(validateFile({ ...file, format: "json", text, result }).issues).toMatchObject([
    { code: "limit", limit: "depth", maximum: 1, locations: [{ line: 1, column: 2 }] },
  ]);
});
