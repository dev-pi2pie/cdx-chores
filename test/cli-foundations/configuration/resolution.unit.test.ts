import { expect, test } from "bun:test";
import {
  blockingIssue,
  resolveConfiguration,
  type CliOverrides,
} from "../../../src/cli/configuration/resolution";
import type { ConfigurationLoad, LoadedFile } from "../../../src/cli/configuration/loader";
import { parseStructuredData, type Format } from "../../../src/structured-data";

function file(source: LoadedFile["source"], text: string, format: Format = "toml"): LoadedFile {
  return {
    source,
    alias: "./" + source + "." + format,
    format,
    text,
    result: parseStructuredData(text, format),
  };
}
function load(...files: LoadedFile[]): ConfigurationLoad {
  const named = files.some((f) => f.source === "explicit");
  const mode = !named ? "automatic" : files.length === 1 ? "explicit" : "combined";
  const sources: ConfigurationLoad["discovery"]["sources"] = files.map(({ source, alias }) => ({
    source,
    role: source === "explicit" ? "preset" : source,
    state: "selected",
    selected: { alias },
    candidates: [],
    shadowed: [],
  }));
  return { discovery: { mode, platform: "linux", roots: [], sources }, files };
}

test("defaults apply after precedence, including explicit false and equal normalized values", () => {
  const snapshot = resolveConfiguration(
    load(
      file("project", '[cli]\ncodex-model="Model-B"\n[codex-bench]\ncompact=false'),
      file(
        "user",
        `[cli]
color-theme="Dark"
[interactive]
codex-model="Model-A"
codex-reasoning-effort="High"
session-retention="Archive"
[codex-bench]
compact=true`,
      ),
    ),
    { cli: { "color-theme": "dark" } },
  );
  expect(snapshot.status).toBe("healthy");
  const { cli, interactive, "codex-bench": bench } = snapshot.sections;
  expect(cli.effective?.["color-theme"]).toEqual({ source: "cli", value: "dark" });
  expect(interactive.effective).toMatchObject({
    "codex-model": { source: "project", sourceSection: "cli", value: "Model-B" },
    "session-retention": { source: "user", sourceSection: "interactive", value: "archive" },
    "codex-reasoning-effort": { source: "user", value: "high" },
    "codex-timeout": { source: "default", value: 30000 },
  });
  expect(bench.effective).toMatchObject({
    compact: { source: "project", value: false },
    "codex-reasoning-effort": { source: "inherited", value: null },
  });
  expect(cli).toMatchObject({
    visible: true,
    effective: {
      "codex-reasoning-effort": { source: "default", value: "low" },
      "session-retention": { source: "default", value: "keep" },
    },
  });
});

test("named files supply only the settings not overridden by the command line", () => {
  const input = load(
    file(
      "explicit",
      '{"interactive":{"codex-model":"A","codex-speed":"FAST",}, "cli":{"codex-speed":"standard","codex-timeout":"1M"}}',
      "jsonc",
    ),
  );
  const snapshot = resolveConfiguration(input, { interactive: { "codex-model": "B" } });
  expect(snapshot.sections.interactive.effective).toMatchObject({
    "codex-model": { value: "B", source: "cli" },
    "codex-speed": { value: "fast", sourceSection: "interactive", source: "explicit" },
    "codex-timeout": { value: 60000, source: "explicit", sourceSection: "cli" },
  });
  expect(snapshot.sections.cli.effective?.["codex-speed"]?.value).toBe("standard");
  expect(snapshot.sections["codex-bench"]).toMatchObject({
    visible: false,
    workload: { pairs: 1, warmups: 1, measured: 3, total: 4 },
  });
  expect(structuredClone(snapshot)).toEqual(snapshot);
  expect(JSON.stringify(snapshot)).not.toContain("1M");
});

test("resolve each key across three files before applying fallback values", () => {
  const input = load(
    file(
      "explicit",
      '[cli]\ncodex-model="named"\n[interactive]\ncodex-speed="fast"\n[codex-bench]\ncompact=false',
    ),
    file(
      "user",
      '[interactive]\ncodex-provider="personal"\n[codex-bench]\nsession-retention="archive"\nruns=2',
    ),
    file("project", '[interactive]\ncodex-model="project"\n[codex-bench]\nruns=4\ncompact=true'),
  );
  const snapshot = resolveConfiguration(input, { "codex-bench": { runs: 1 } });
  expect(snapshot.status).toBe("healthy");
  expect(snapshot.sections.interactive.effective).toMatchObject({
    "codex-model": { source: "explicit", sourceSection: "cli", value: "named" },
    "codex-speed": { source: "explicit", sourceSection: "interactive", value: "fast" },
    "codex-provider": { source: "user", value: "personal" },
  });
  expect(snapshot.sections["codex-bench"].effective).toMatchObject({
    "codex-model": { source: "inherited", value: null },
    "codex-provider": { source: "inherited", value: null },
    "session-retention": { source: "user", value: "archive" },
    "show-token-usage": { source: "default", value: false },
    compact: { source: "explicit", value: false },
    runs: { source: "cli", value: 1 },
  });
  expect(resolveConfiguration(input).sections["codex-bench"].effective?.runs).toMatchObject({
    source: "project",
    value: 4,
  });
});

test("higher-priority preferences cannot hide independent helper and benchmark errors", () => {
  const snapshot = resolveConfiguration(
    load(
      file("user", '[cli]\ncodex-speed="inherit"'),
      file("project", "[codex-bench]\nruns=-1"),
      file("explicit", '[cli]\ncodex-speed="fast"\n[codex-bench]\nruns=2'),
    ),
    { "codex-bench": { runs: 1 } },
  );
  expect(snapshot.issues).toMatchObject([
    { source: "user", code: "invalid", scope: "helper", keys: ["codex-speed"] },
    { source: "project", code: "invalid", scope: "command", keys: ["runs"] },
  ]);
  expect(snapshot.sections.interactive.status).toBe("blocked");
  expect(blockingIssue(snapshot, "cli")?.source).toBe("user");
  expect(blockingIssue(snapshot, "codex-bench")?.source).toBe("project");
  expect(blockingIssue(snapshot)).toBeUndefined();
});

test("a fatal parse keeps both definition sites and still reports the other file's errors", () => {
  const snapshot = resolveConfiguration(
    load(
      file("user", "x = 1\nx = 2\ny = 3\ny = 4"),
      file("project", '{"interactive":null, "rename":{"file":{"bad":0}}}', "json"),
    ),
  );
  expect(snapshot.issues).toMatchObject([
    {
      code: "duplicate",
      source: "user",
      locations: [
        { line: 1, column: 1 },
        { line: 2, column: 1 },
      ],
    },
    { code: "shape", source: "project", section: "interactive" },
    { code: "unknown-section", source: "project", keys: ["rename"] },
  ]);
  expect(snapshot.files.map((f) => f.status)).toEqual(["invalid", "invalid"]);
  expect(snapshot.sections.interactive.status).toBe("invalid");
  expect(snapshot.sections.cli.status).toBe("blocked");
  expect(Object.values(snapshot.sections).every((s) => s.effective === null)).toBe(true);
  expect(blockingIssue(snapshot)).toBeDefined();
});

test("helper errors survive overrides without blocking unrelated commands", () => {
  const snapshot = resolveConfiguration(
    load(
      file("user", "[cli]\ncodex-speed=1"),
      file("project", '[cli]\ncodex-speed="fast"\ncolor-theme="light"'),
    ),
    { interactive: { "codex-speed": "standard" } },
  );
  expect(snapshot.sections.cli).toMatchObject({
    status: "invalid",
    effective: { "color-theme": { value: "light" } },
  });
  expect(snapshot.sections.interactive.status).toBe("blocked");
  expect(blockingIssue(snapshot, "interactive")?.scope).toBe("helper");
  expect(blockingIssue(snapshot, "cli")?.scope).toBe("helper");
  expect(blockingIssue(snapshot)).toBeUndefined();
  expect(blockingIssue(snapshot, "codex-bench")).toBeUndefined();
  const menu = resolveConfiguration(load(file("user", "[interactive]\ncodex-speed=1")));
  expect(blockingIssue(menu, "cli")).toBeUndefined();
  expect(blockingIssue(menu, "interactive")?.scope).toBe("command");
});

test("an invalid global option suppresses all settings even with a CLI override", () => {
  const snapshot = resolveConfiguration(load(file("user", '[cli]\ncolor-theme="bad"')), {
    cli: { "color-theme": "auto" },
  });
  expect(snapshot.sections.cli.status).toBe("invalid");
  expect(snapshot.sections.interactive.status).toBe("blocked");
  expect(Object.values(snapshot.sections).every((s) => s.effective === null)).toBe(true);
});

test("conflicts are diagnosed once per source and cannot be overridden", () => {
  const snapshot = resolveConfiguration(
    load(
      file("user", '[codex-bench]\ncodex-model=["A"]\ncodex-speed=["fast"]\ncase=["A=FAST"]'),
      file("project", '[codex-bench]\ncase=["B=standard"]'),
    ),
    { "codex-bench": { "codex-speed": ["fast"], case: [{ model: "C", requestedSpeed: null }] } },
  );
  expect(snapshot.issues).toMatchObject([
    {
      code: "conflict",
      source: "user",
      keys: ["codex-model", "codex-speed", "case"],
      locations: [{ line: 2 }, { line: 3 }, { line: 4 }],
    },
    { code: "conflict", source: "cli", keys: ["codex-speed", "case"] },
  ]);
  expect(blockingIssue(snapshot, "codex-bench")).toBeDefined();
  expect(blockingIssue(snapshot, "interactive")).toBeUndefined();
});

test("a new comparison replaces both axes while unrelated settings and duplicate pairs survive", () => {
  const user = file(
    "user",
    '[codex-bench]\ncodex-model=["A","B"]\ncodex-speed=["Fast","Standard"]\nruns=2',
  );
  const project = file("project", '[codex-bench]\ncase=["C=Inherit","C=Fast","C=FAST"]');
  const bench = (input: ConfigurationLoad, cli: CliOverrides["codex-bench"] = {}) =>
    resolveConfiguration(input, { "codex-bench": cli }).sections["codex-bench"];
  const models = ["D"];
  const single = bench(load(user), { "codex-model": models });
  models.push("E");
  expect(single).toMatchObject({
    effective: {
      "codex-model": { source: "cli", value: ["D"] },
      "codex-speed": { source: "inherited", value: null },
    },
    workload: { pairs: 1, total: 3 },
  });
  const cases = bench(load(user, project), { compact: true });
  expect(cases).toMatchObject({
    effective: {
      case: {
        source: "project",
        value: [
          { model: "C", requestedSpeed: null },
          { model: "C", requestedSpeed: "fast" },
          { model: "C", requestedSpeed: "fast" },
        ],
      },
    },
    workload: { pairs: 3, measured: 6, warmups: 3, total: 9 },
  });
  expect(cases.effective).not.toHaveProperty("codex-model");
  const replaced = bench(load(user, project), { "codex-speed": ["fast"] });
  expect(replaced.effective).not.toHaveProperty("case");
  expect(replaced).toMatchObject({
    workload: { pairs: 1, total: 3 },
    effective: { "codex-model": { source: "inherited" } },
  });
});

test("only a combined overflow can be repaired by reducing the effective workload", () => {
  const input = load(
    file("user", "[codex-bench]\nruns=4503599627370495"),
    file("project", '[codex-bench]\ncodex-speed=["standard","fast"]'),
  );
  const overflow = resolveConfiguration(input);
  expect(overflow.issues).toMatchObject([
    {
      code: "workload",
      contributors: [
        { key: "runs", source: "user", location: { line: 2 } },
        { key: "codex-speed", source: "project", location: { line: 2 } },
      ],
    },
  ]);
  expect(overflow.sections["codex-bench"]).not.toHaveProperty("workload");
  expect(overflow.files.every((f) => f.status === "valid")).toBe(true);
  expect(blockingIssue(overflow, "interactive")).toBeUndefined();
  const cli = { "codex-bench": { runs: 1 } };
  expect(resolveConfiguration(input, cli).sections["codex-bench"]).toMatchObject({
    status: "valid",
    workload: { total: 4 },
  });
  for (const runs of ["3.0", "2026-01-01", "0"]) {
    const invalid = resolveConfiguration(load(file("user", "[codex-bench]\nruns=" + runs)), cli);
    expect(invalid.issues).toMatchObject([
      { code: "invalid", scope: "command", section: "codex-bench" },
    ]);
    expect(blockingIssue(invalid, "interactive")).toBeUndefined();
  }
});
