import { expect, test } from "bun:test";
import { Command } from "commander";
import { normalizeCliArgv } from "../../../src/cli/program/argv";

function parse(...args: string[]) {
  const program = new Command();
  program.command("rename").command("file").option("-p, --prefix <prefix>");
  program.command("data").command("query").option("-o, --output <path>").command("codex");
  return normalizeCliArgv(["node", "cdx-chores", ...args], program);
}

test("global file selectors reject missing paths, repetition and conflicts in either order", () => {
  for (const args of [
    ["--config"],
    ["--config="],
    ["--config", "a.json", "--config=b.toml"],
    ["--no-config", "--config=a.json"],
    ["--config", "a.json", "--no-config"],
  ])
    expect(() => parse(...args)).toThrow(/--config/);
  expect(parse("--config=--flag.json").files).toEqual({ mode: "explicit", path: "--flag.json" });
});

test("local option values and the positional tail cannot change file mode", () => {
  for (const value of ["--config", "--config=private.toml", "--no-config"]) {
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
    expect(result.files).toEqual({ mode: "explicit", path: "named.toml" });
    expect(result.argv.slice(2)).toEqual([
      "rename",
      "file",
      "--prefix=" + value,
      "--",
      "--no-config",
    ]);
  }
});
