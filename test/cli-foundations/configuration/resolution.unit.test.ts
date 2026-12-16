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

test("benchmarks resolve shared values per file before moving to the next source", () => {
  const user = file("user", '[codex-bench]\nsession-retention="keep"\ncodex-provider="user"');
  const project = file(
    "project",
    '[cli]\nsession-retention="delete"\ncodex-reasoning-effort="low"',
  );
  const preset = file("explicit", '[cli]\ncodex-provider="preset"');
  const bench = (...files: LoadedFile[]) =>
    resolveConfiguration(load(...files)).sections["codex-bench"].effective!;
  expect(bench()["codex-reasoning-effort"]).toEqual({ source: "inherited", value: null });
  expect(bench(user)["session-retention"]).toEqual({
    source: "user",
    sourceSection: "codex-bench",
    value: "keep",
  });
  expect(bench(user, project, preset)).toMatchObject({
    "session-retention": { source: "project", sourceSection: "cli", value: "delete" },
    "codex-provider": { source: "explicit", sourceSection: "cli", value: "preset" },
    "codex-reasoning-effort": { source: "project", sourceSection: "cli", value: "low" },
  });
  const overrides = file(
    "project",
    `[cli]
session-retention="delete"
codex-provider="same"
[codex-bench]
session-retention="archive"
codex-provider="same"`,
  );
  expect(bench(user, overrides)).toMatchObject({
    "session-retention": { source: "project", sourceSection: "codex-bench", value: "archive" },
    "codex-provider": { source: "project", sourceSection: "codex-bench", value: "same" },
  });
  const flags = resolveConfiguration(load(user, overrides), {
    "codex-bench": { "session-retention": "keep" },
  });
  expect(flags.sections["codex-bench"].effective?.["session-retention"]).toEqual({
    source: "cli",
    value: "keep",
  });
});

test("each file can supply a separate benchmark default without sharing helper axes", () => {
  const snapshot = resolveConfiguration(
    load(
      file("user", '[cli]\ncodex-provider="user"\ncodex-speed="fast"'),
      file("project", '[cli]\ncodex-reasoning-effort="high"\ncodex-model="helper"'),
      file("explicit", '[cli]\nsession-retention="keep"\ncodex-timeout="2m"'),
    ),
  );
  expect(snapshot.sections["codex-bench"].effective).toMatchObject({
    "codex-provider": { source: "user", sourceSection: "cli", value: "user" },
    "codex-reasoning-effort": { source: "project", sourceSection: "cli", value: "high" },
    "session-retention": { source: "explicit", sourceSection: "cli", value: "keep" },
    "codex-model": { source: "inherited", value: null },
    "codex-speed": { source: "inherited", value: null },
  });
  expect(snapshot.sections["codex-bench"].effective).not.toHaveProperty("codex-timeout");
});

test.each(["codex-provider", "codex-reasoning-effort", "session-retention"])(
  "invalid [cli] %s blocks only consumers of shared settings even after overrides",
  (key) => {
    const snapshot = resolveConfiguration(
      load(
        file("user", `[cli]\n${key}=false`),
        file(
          "project",
          '[cli]\nno-color=true\n[codex-bench]\ncodex-provider="valid"\ncodex-reasoning-effort="low"\nsession-retention="keep"',
        ),
      ),
      {
        "codex-bench": {
          "codex-provider": "override",
          "codex-reasoning-effort": "high",
          "session-retention": "archive",
        },
      },
    );
    expect(snapshot.issues).toMatchObject([
      { scope: "shared", source: "user", section: "cli", keys: [key] },
    ]);
    expect(snapshot.sections.cli.status).toBe("invalid");
    expect(snapshot.sections.cli.effective?.["no-color"]?.value).toBe(true);
    expect(blockingIssue(snapshot)).toBeUndefined();
    expect(blockingIssue(snapshot, "cli")).toBe(snapshot.issues[0]);
    for (const section of ["interactive", "codex-bench"] as const) {
      expect(snapshot.sections[section]).toMatchObject({ status: "blocked", effective: null });
      expect(blockingIssue(snapshot, section)).toBe(snapshot.issues[0]);
      const local = resolveConfiguration(load(file("user", `[${section}]\n${key}=false`)));
      expect(blockingIssue(local, section)?.scope).toBe("command");
      expect(blockingIssue(local, "cli")).toBeUndefined();
      expect(
        blockingIssue(local, section === "interactive" ? "codex-bench" : "interactive"),
      ).toBeUndefined();
    }
  },
);

test.each(["codex-speed", "codex-model", "codex-timeout"])(
  "invalid helper %s preserves valid shared settings for benchmarks",
  (key) => {
    const snapshot = resolveConfiguration(
      load(file("project", `[cli]\n${key}=false\nsession-retention="delete"`)),
    );
    expect(blockingIssue(snapshot, "interactive")?.scope).toBe("helper");
    expect(blockingIssue(snapshot, "codex-bench")).toBeUndefined();
    expect(snapshot.sections["codex-bench"]).toMatchObject({
      status: "valid",
      effective: { "session-retention": { value: "delete", sourceSection: "cli" } },
    });
  },
);

test("display defaults and explicit false retain their independent sources", () => {
  expect(resolveConfiguration(load()).sections.cli.effective).toMatchObject({
    "no-color": { source: "default", value: false },
    "path-style": { source: "default", value: "relative" },
  });
  const user = file("user", '[cli]\nno-color=true\npath-style="absolute"');
  const project = file("project", "[cli]\nno-color=false");
  expect(resolveConfiguration(load(user, project)).sections.cli.effective).toMatchObject({
    "no-color": { source: "project", sourceSection: "cli", value: false },
    "path-style": { source: "user", sourceSection: "cli", value: "absolute" },
  });
  const named = file("explicit", '[cli]\npath-style="Relative"');
  const input = load(user, project, named);
  expect(resolveConfiguration(input).sections.cli.effective).toMatchObject({
    "no-color": { source: "project", value: false },
    "path-style": { source: "explicit", value: "relative" },
  });
  const flags = { cli: { "no-color": true, "path-style": "absolute" } } as const;
  expect(resolveConfiguration(input, flags).sections.cli.effective).toMatchObject({
    "no-color": { source: "cli", value: true },
    "path-style": { source: "cli", value: "absolute" },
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
      file("project", '[cli]\ncodex-speed="fast"\ncolor-theme="light"\nno-color=true'),
    ),
    { interactive: { "codex-speed": "standard" } },
  );
  expect(snapshot.sections.cli.status).toBe("invalid");
  expect(snapshot.sections.cli.effective).toEqual({
    "color-theme": { value: "light", source: "project", sourceSection: "cli" },
    "no-color": { value: true, source: "project", sourceSection: "cli" },
    "path-style": { value: "relative", source: "default" },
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

test.each(['color-theme="bad"', 'path-style="abs"', 'no-color="false"'])(
  "invalid global %s suppresses all settings even with CLI overrides",
  (invalid) => {
    const snapshot = resolveConfiguration(load(file("user", "[cli]\n" + invalid)), {
      cli: { "color-theme": "auto", "path-style": "absolute", "no-color": true },
    });
    expect(blockingIssue(snapshot)?.scope).toBe("global");
    expect(snapshot.sections.cli.status).toBe("invalid");
    expect(snapshot.sections.interactive.status).toBe("blocked");
    expect(Object.values(snapshot.sections).every((s) => s.effective === null)).toBe(true);
  },
);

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

test("only a Preset inserts its cases among CLI occurrences, including duplicates", () => {
  const preset = file(
    "explicit",
    '[codex-bench]\ncase=["A=fast","B=standard"]\nruns=3\nsession-retention="archive"',
  );
  const input = load(file("project", '[codex-bench]\ncodex-model=["Project"]'), preset);
  const cli = {
    "codex-bench": { case: ["C", "C"].map((model) => ({ model, requestedSpeed: null })), runs: 1 },
  };
  for (const [index, models] of [
    [0, ["A", "B", "C", "C"]],
    [1, ["C", "A", "B", "C"]],
    [2, ["C", "C", "A", "B"]],
  ] as const) {
    const result = resolveConfiguration(input, cli, { case: index }).sections["codex-bench"];
    expect(result).toMatchObject({
      status: "valid",
      effective: {
        case: { source: "combined", value: models.map((model) => ({ model })) },
        runs: { source: "cli", value: 1 },
        "session-retention": { value: "archive" },
      },
      workload: { pairs: 4, warmups: 4, measured: 4, total: 8 },
    });
  }
  expect(cli["codex-bench"].case).toHaveLength(2);
  for (const role of ["explicit-project", "explicit-user"] as const) {
    input.discovery.sources[1]!.role = role;
    const result = resolveConfiguration(input, cli, { case: 1 }).sections["codex-bench"];
    expect(result.effective?.case).toEqual({ source: "cli", value: cli["codex-bench"].case });
    expect(resolveConfiguration(input).sections["codex-bench"].effective?.case?.source).toBe(
      "explicit",
    );
  }
});

test("the invocation replaces the entire automatic matrix and retains independent scalars", () => {
  const input = load(
    file("project", '[codex-bench]\ncodex-model=["old"]\ncodex-speed=["ultrafast"]\nruns=5'),
    file("explicit", '[codex-bench]\ncodex-speed=["fast","standard"]'),
  );
  expect(resolveConfiguration(input).sections["codex-bench"]).toMatchObject({
    effective: {
      "codex-model": { source: "inherited", value: null },
      "codex-speed": { source: "explicit", value: ["fast", "standard"] },
      runs: { source: "project", value: 5 },
    },
    workload: { pairs: 2, measured: 10, total: 12 },
  });
  const cli = {
    "codex-bench": { "codex-model": ["A", "A"], "codex-speed": ["standard", "fast"] },
  } satisfies CliOverrides;
  const result = resolveConfiguration(input, cli, { "codex-speed": 1 });
  expect(result.sections["codex-bench"]).toMatchObject({
    effective: {
      "codex-model": { source: "cli", value: ["A", "A"] },
      "codex-speed": { source: "combined", value: ["standard", "fast", "standard", "fast"] },
    },
    workload: { pairs: 8, measured: 40, total: 48 },
  });
});

test("Preset conflicts and combined overflows retain the contributing flags and file locations", () => {
  const input = load(
    file("user", "[codex-bench]\nruns=4503599627370495"),
    file("explicit", '[codex-bench]\ncase=["A=fast"]'),
  );
  const matrix = resolveConfiguration(input, {
    "codex-bench": { "codex-model": ["B"], "codex-speed": ["fast"] },
  });
  expect(matrix.issues).toMatchObject([
    {
      code: "conflict",
      scope: "command",
      source: "effective",
      path: "./explicit.toml",
      contributors: [
        { key: "codex-model", source: "cli" },
        { key: "codex-speed", source: "cli" },
        { key: "case", source: "explicit", location: { line: 2 } },
      ],
    },
  ]);
  expect(blockingIssue(matrix, "interactive")).toBeUndefined();
  const extra = { case: [{ model: "B", requestedSpeed: null }] };
  const overflow = resolveConfiguration(input, { "codex-bench": extra });
  expect(overflow.issues).toMatchObject([
    {
      code: "workload",
      contributors: [
        { key: "runs", source: "user", location: { line: 2 } },
        { key: "case", source: "cli" },
        { key: "case", source: "explicit", location: { line: 2 } },
      ],
    },
  ]);
  expect(
    resolveConfiguration(input, { "codex-bench": { ...extra, runs: 1 } }).sections["codex-bench"],
  ).toMatchObject({ status: "valid", workload: { total: 4 } });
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
