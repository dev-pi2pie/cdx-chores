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

test("all direct helpers share Interactive's scalar options under their canonical paths", () => {
  const helpers = [
    "rename.file",
    "rename.batch",
    "data.query.codex",
    "data.stack",
    "md.pdf-profile.codex",
    "md.pdf-template.codex",
    "md.pdf-project.codex",
  ] as const;
  expect(Object.keys(sections).sort()).toEqual(
    ["cli", "interactive", "codex-bench", ...helpers].sort(),
  );
  expect(Object.keys(sections.cli)).toEqual(["color-theme"]);
  const keys = [
    "codex-model",
    "codex-provider",
    "codex-reasoning-effort",
    "codex-speed",
    "codex-timeout",
    "session-retention",
  ];
  for (const section of ["interactive", ...helpers] as const) {
    expect(Object.keys(sections[section]).sort()).toEqual(keys);
  }
});

test("only supported own keys are configurable", () => {
  for (const key of ["version", "constructor", "__proto__", "toString", "batch-rename"]) {
    expect(isSection(key)).toBe(false);
    expect(parsePreference("interactive", key, "string", "x")).toEqual({ error: "unknown" });
  }
  for (const key of ["codex-timeout", "prompt-file", "show-prompt", "json", "no-compact"]) {
    expect(parsePreference("codex-bench", key, "string", "x")).toEqual({ error: "unknown" });
  }
  expect(parsePreference("rename.batch", "codex-images-timeout", "string", "1m")).toEqual({
    error: "unknown",
  });
});

test("the same preferences preserve case and normalize choices across formats", () => {
  expect(preference("jsonc", "cli", "color-theme", '/* automatic */ "AUTO"')).toEqual({
    value: "auto",
  });
  expect(preference("toml", "interactive", "codex-timeout", '"2M"')).toEqual({ value: 120000 });
  expect(preference("json", "data.stack", "codex-provider", '" Provider-A "')).toEqual({
    value: "Provider-A",
  });
  expect(preference("toml", "rename.file", "session-retention", '"DELETE"')).toEqual({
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
