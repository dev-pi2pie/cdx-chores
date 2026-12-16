import { expect, test } from "bun:test";
import { Command } from "commander";
import { normalizeCliArgv } from "../../../src/cli/program/argv";

function parse(...args: string[]) {
  const program = new Command();
  program.command("rename").command("file").option("-p, --prefix <prefix>");
  program.command("data").command("query").option("-o, --output <path>").command("codex");
  program
    .command("codex-bench")
    .option("--case <pair>")
    .option("--codex-model <model>")
    .option("--codex-speed <speed>")
    .option("--prompt-file <path>")
    .option("--runs <count>");
  return normalizeCliArgv(["node", "cdx-chores", ...args], program);
}

test("the selector combination determines discovery independently of argument order", () => {
  const file = "--config=named.toml";
  const skip = "--no-auto-config";
  const disable = "--no-config";
  for (const [args, files] of [
    [[], { mode: "automatic" }],
    [[file], { mode: "combined", path: "named.toml" }],
    [[skip], { mode: "disabled" }],
    [[file, skip], { mode: "explicit", path: "named.toml" }],
    [[disable], { mode: "disabled" }],
    [[disable, skip], { mode: "disabled" }],
  ] as const) {
    expect(parse(...args).files).toEqual(files);
    expect(parse(...args.toReversed()).files).toEqual(files);
  }
  for (const args of [
    [file, disable],
    [file, disable, skip],
    [file, skip, disable],
    [skip, file, disable],
  ]) {
    expect(() => parse(...args)).toThrow("--config and --no-config cannot be used together");
    expect(() => parse(...args.toReversed())).toThrow(
      "--config and --no-config cannot be used together",
    );
  }
});

test("global file selectors reject missing paths and repeated logical options", () => {
  for (const args of [
    ["--config"],
    ["--config="],
    ["--config", "--no-auto-config"],
    ["--config", "a.json", "--config=b.toml"],
    ["--config=a.json", "rename", "file", "--config", "a.json"],
  ])
    expect(() => parse(...args)).toThrow(/--config/);
  for (const flag of ["--no-config", "--no-auto-config"])
    expect(() => parse(flag, "rename", "file", flag)).toThrow(flag + " may only be specified once");
  expect(parse("--config=--flag.json").files).toEqual({ mode: "combined", path: "--flag.json" });
});

test("local option values and the positional tail cannot change file mode", () => {
  for (const value of ["--config", "--config=private.toml", "--no-config", "--no-auto-config"]) {
    const nested = parse("data", "query", "codex", "--output", value, "--print-sql");
    expect(nested.files).toEqual({ mode: "automatic" });
    expect(nested.configArgvIndex).toBeUndefined();
    expect(nested.argv.slice(-2)).toEqual(["--output=" + value, "--print-sql"]);
    const result = parse(
      "--config",
      "named.toml",
      "rename",
      "file",
      "-p",
      value,
      "--",
      "--no-config",
    );
    expect(result.files).toEqual({ mode: "combined", path: "named.toml" });
    expect(result.argv.slice(2)).toEqual([
      "rename",
      "file",
      "--prefix=" + value,
      "--",
      "--no-config",
    ]);
  }
});

test("only explicit display overrides survive normalization and the positional tail stays intact", () => {
  const tail = [
    "--",
    "--no-color",
    "--abs",
    "--color-theme=dark",
    "--config",
    "other.toml",
    "--no-auto-config",
  ];
  const omitted = parse("rename", "file", ...tail);
  expect(omitted.argv.slice(2)).toEqual(["rename", "file", ...tail]);
  expect(omitted.files).toEqual({ mode: "automatic" });
  expect(omitted.configArgvIndex).toBeUndefined();
  expect(omitted.noColor).toBeUndefined();
  expect(omitted.displayPathStyle).toBeUndefined();
  expect(omitted.colorTheme).toBeUndefined();
  const explicit = parse(
    "--absolute",
    "rename",
    "--no-color",
    "file",
    "--color-theme",
    "auto",
    ...tail,
  );
  expect(explicit.argv).toEqual(omitted.argv);
  expect(explicit).toMatchObject({
    noColor: true,
    displayPathStyle: "absolute",
    colorTheme: "auto",
  });
});

test("the named file retains one insertion point among repeated cases and matrix axes", () => {
  const command = ["codex-bench"];
  const first = ["--case", "C=fast", "--runs", "1"];
  const last = ["--case=D=standard", "--case", "C=fast"];
  const matrix = ["--codex-model=C", "--codex-speed", "fast"];
  for (const [before, after] of [
    [[], [...command, ...first, ...last]],
    [command, [...first, ...last]],
    [[...command, ...first], last],
    [[...command, ...first, ...last], []],
    [
      [...command, ...matrix],
      ["--codex-speed=standard", "--codex-model", "C"],
    ],
  ] as const) {
    for (const selector of [["--config", "prefs.toml"], ["--config=prefs.toml"]]) {
      const result = parse(
        "--abs",
        ...before,
        "--no-color",
        ...selector,
        "--no-auto-config",
        ...after,
      );
      expect(result.files).toEqual({ mode: "explicit", path: "prefs.toml" });
      expect(result.configArgvIndex).toBeDefined();
      expect(result.argv.slice(0, result.configArgvIndex)).toEqual([
        "node",
        "cdx-chores",
        ...before,
      ]);
      expect(result.argv.slice(result.configArgvIndex)).toEqual([...after]);
    }
  }
});

test("benchmark insertion counts parsed occurrences per axis and skips flag-shaped data", () => {
  expect(parse("--config=f.toml", "codex-bench", "--case", "A=fast").comparisonOffsets).toEqual({});
  expect(
    parse(
      "codex-bench",
      "--case=A=fast",
      "--case",
      "A=fast",
      "--no-color",
      "--config",
      "f.toml",
      "--case=B=fast",
    ).comparisonOffsets,
  ).toEqual({ case: 2 });
  expect(
    parse(
      "codex-bench",
      "--prompt-file",
      "--codex-speed",
      "--codex-model=one",
      "--codex-speed",
      "standard",
      "--codex-model",
      "two",
      "--config=f.toml",
      "--codex-speed=fast",
    ).comparisonOffsets,
  ).toEqual({ "codex-model": 2, "codex-speed": 1 });
  expect(parse("codex-bench", "--", "--config=f.toml").comparisonOffsets).toBeUndefined();
  expect(parse("data", "--config=f.toml", "query", "codex").comparisonOffsets).toBeUndefined();
});
