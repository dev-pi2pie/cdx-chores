import { expect, test } from "bun:test";
import { parseStructuredData, type Format } from "../../../src/structured-data";
import {
  isSection,
  parsePreference,
  sections,
  type Section,
} from "../../../src/cli/configuration/schema";

function preference(format: Format, section: Section, key: string, token: string) {
  const doc = parseStructuredData(format === "toml" ? "v=" + token : '{"v":' + token + "}", format);
  if (!doc.ok) throw Error(doc.diagnostic.code);
  return parsePreference(section, key, doc.origin(["v"])!.kind, (doc.value as { v: unknown }).v);
}

test("shared helper defaults and Interactive overrides use the same six scalar keys", () => {
  expect(Object.keys(sections).sort()).toEqual(["cli", "codex-bench", "interactive"]);
  const keys = [
    "codex-model",
    "codex-provider",
    "codex-reasoning-effort",
    "codex-speed",
    "codex-timeout",
    "session-retention",
  ];
  expect(Object.keys(sections.interactive).sort()).toEqual(keys);
  expect(Object.keys(sections.cli).sort()).toEqual(
    [...keys, "color-theme", "no-color", "path-style"].sort(),
  );
});

test.each(["toml", "jsonc", "json"] as const)(
  "display preferences in %s are CLI-only and strictly typed",
  (format) => {
    for (const flag of [true, false]) {
      expect(preference(format, "cli", "no-color", String(flag))).toEqual({ value: flag });
    }
    for (const value of ['"true"', '"false"', "0", "1"]) {
      expect(preference(format, "cli", "no-color", value)).toEqual({ error: "invalid" });
    }
    for (const style of ["Absolute", "RELATIVE"]) {
      expect(preference(format, "cli", "path-style", JSON.stringify(style))).toEqual({
        value: style.toLowerCase(),
      });
    }
    for (const value of ['"abs"', '"rel"', '"absolute "', "false", "1"]) {
      expect(preference(format, "cli", "path-style", value)).toEqual({ error: "invalid" });
    }
    for (const section of ["interactive", "codex-bench"] as const) {
      expect(preference(format, section, "no-color", "true")).toEqual({ error: "unknown" });
      expect(preference(format, section, "path-style", '"absolute"')).toEqual({ error: "unknown" });
    }
  },
);

test("only supported own keys are configurable", () => {
  for (const key of ["version", "constructor", "__proto__", "toString", "batch-rename"]) {
    expect(isSection(key)).toBe(false);
    expect(parsePreference("interactive", key, "string", "x")).toEqual({ error: "unknown" });
  }
  for (const key of ["codex-timeout", "prompt-file", "show-prompt", "json", "no-compact"]) {
    expect(parsePreference("codex-bench", key, "string", "x")).toEqual({ error: "unknown" });
  }
  expect(parsePreference("cli", "codex-images-timeout", "string", "1m")).toEqual({
    error: "unknown",
  });
});

test("the same preferences preserve case and normalize choices across formats", () => {
  expect(preference("jsonc", "cli", "color-theme", '/* automatic */ "AUTO"')).toEqual({
    value: "auto",
  });
  expect(preference("toml", "interactive", "codex-timeout", '"2M"')).toEqual({ value: 120000 });
  expect(preference("json", "cli", "codex-provider", '" Provider-A "')).toEqual({
    value: "Provider-A",
  });
  expect(preference("toml", "cli", "session-retention", '"DELETE"')).toEqual({
    value: "delete",
  });
  expect(preference("json", "codex-bench", "compact", "false")).toEqual({ value: false });
  expect(preference("json", "codex-bench", "compact", '"false"')).toEqual({ error: "invalid" });
});

test("benchmark lists retain order, duplicate cases and the model prefix through the last equals sign", () => {
  const pair = { model: "Team=Model", requestedSpeed: "fast" } as const;
  expect(
    preference("toml", "codex-bench", "case", '["Team=Model=FAST","B=Inherit","Team=Model=fast"]'),
  ).toEqual({
    value: [pair, { model: "B", requestedSpeed: null }, pair],
  });
  expect(preference("json", "codex-bench", "codex-speed", '["Fast","ULTRAFAST"]')).toEqual({
    value: ["fast", "ultrafast"],
  });
  expect(preference("json", "codex-bench", "codex-speed", '["Fast","inherit"]')).toEqual({
    error: "invalid",
    index: 1,
  });
  expect(preference("json", "codex-bench", "codex-model", "[]")).toEqual({ error: "invalid" });
  expect(preference("json", "codex-bench", "codex-model", '"A"')).toEqual({ error: "invalid" });
  expect(preference("json", "interactive", "codex-model", '["A"]')).toEqual({ error: "invalid" });
});

test("runs accepts only native positive safe integers", () => {
  expect(preference("toml", "codex-bench", "runs", "0x03")).toEqual({ value: 3 });
  expect(preference("json", "codex-bench", "runs", "9007199254740991")).toEqual({
    value: Number.MAX_SAFE_INTEGER,
  });
  for (const value of ["0", "-1", "9007199254740992", "3.0", "3e0", '"3"', "1979-05-27"]) {
    expect(preference("toml", "codex-bench", "runs", value)).toEqual({ error: "invalid" });
  }
});
