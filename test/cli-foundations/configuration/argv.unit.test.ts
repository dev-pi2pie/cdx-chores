import { expect, test } from "bun:test";
import { Command } from "commander";
import { normalizeCliArgv } from "../../../src/cli/program/argv";

function parse(...args: string[]) {
  const program = new Command();
  program.command("rename").command("file").option("-p, --prefix <prefix>");
  program.command("data").command("query").option("-o, --output <path>").command("codex");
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
