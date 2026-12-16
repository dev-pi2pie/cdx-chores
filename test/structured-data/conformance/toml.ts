import assert from "node:assert/strict";
import { parseStructuredData } from "../../../src/structured-data";

export function checkToml() {
  const text = `[[export]]
name = "preview"
[[export]]
name = "archive"
settings = {
  "file.ext" = "\\x70df", # quoted dots stay in one key
  enabled = true,
  window = [08:45, 17:30],
  batch = 0b1_100,
}
[export.schedule]
start = 2028-02-29T08:45+05:30`;
  const result = parseStructuredData(text, "toml");
  assert(result.ok);
  const rows = (result.value as Record<string, unknown>).export;
  assert(Array.isArray(rows));
  assert.equal(rows.length, 2);
  assert.deepEqual({ ...rows[0] }, { name: "preview" });
  const { settings, schedule, name } = rows[1];
  assert.equal(name, "archive");
  assert.equal(Object.getPrototypeOf(settings), null);
  assert.deepEqual(
    { ...settings },
    {
      "file.ext": "pdf",
      enabled: true,
      window: [
        { kind: "local-time", raw: "08:45" },
        { kind: "local-time", raw: "17:30" },
      ],
      batch: 12,
    },
  );
  assert.deepEqual(schedule.start, { kind: "offset-date-time", raw: "2028-02-29T08:45+05:30" });
  const span = result.origin(["export", 1, "settings", "file.ext"])?.key;
  assert(span);
  assert.equal(text.slice(span.start, span.end), '"file.ext"');

  for (const [suffix, code] of [
    ["end = 2027-02-29", "syntax"],
    ["start = 2028-03-01", "duplicate"],
    ["[export.settings]", "definition-conflict"],
  ] as const) {
    const rejected = parseStructuredData(text + "\n" + suffix, "toml");
    assert(!rejected.ok);
    assert.equal(rejected.diagnostic.code, code, suffix);
  }
}
