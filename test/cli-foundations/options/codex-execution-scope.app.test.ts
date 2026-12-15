import { describe, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { Command } from "commander";

import { registerCliCommands } from "../../../src/cli/commands";
import { createCapturedRuntime, runCli, withTempFixtureDir } from "../../helpers/cli-test-utils";

const flags = [
  "--codex-model",
  "--codex-provider",
  "--codex-reasoning-effort",
  "--codex-speed",
  "--session-retention",
];

function harness() {
  const { runtime, stdout, stderr } = createCapturedRuntime();
  const actionEntries: string[] = [];
  const program = new Command()
    .exitOverride()
    .configureOutput({
      writeOut: (value) => stdout.write(value),
      writeErr: (value) => stderr.write(value),
    })
    .hook("preAction", (_program, actionCommand) => {
      actionEntries.push(actionCommand.name());
      throw new Error("Registration scope checks must not enter action work.");
    });
  registerCliCommands(program, runtime);
  return {
    program,
    stdout,
    stderr,
    actionEntries,
    parse: (args: string[]) => program.parseAsync(args, { from: "user" }),
  };
}

function localFlags(path: string[]) {
  let { program } = harness();
  for (const name of path) {
    const child = program.commands.find((command) => command.name() === name);
    if (!child) throw new Error(`Missing command: ${path.join(" ")}`);
    program = child;
  }
  return program.options.map((option) => option.long);
}

describe("Codex execution command scope", () => {
  test.each(
    [
      ["rename", "file"],
      ["rename", "batch"],
      ["batch-rename"],
      ["interactive"],
      ["codex-bench"],
      ["data", "query", "codex"],
      ["data", "stack"],
      ["md", "pdf-profile", "codex"],
      ["md", "pdf-template", "codex"],
      ["md", "pdf-project", "codex"],
    ].map((command) => ({ command })),
  )("registers execution options on %j", ({ command }) => {
    const registered = localFlags(command);
    for (const flag of flags) expect(registered).toContain(flag);
  });

  test.each(
    [
      [],
      ["rename"],
      ["rename", "cleanup"],
      ["data"],
      ["data", "query"],
      ["data", "extract"],
      ["md"],
      ["md", "to-pdf"],
      ["md", "pdf-profile"],
      ["md", "pdf-template"],
      ["md", "pdf-project"],
    ].map((command) => ({ command })),
  )("keeps execution options off %j", ({ command }) => {
    const registered = localFlags(command);
    for (const flag of flags) expect(registered).not.toContain(flag);
  });

  test.each(
    [
      [],
      ["rename", "cleanup", "missing-input"],
      ["data", "query", "missing.csv", "--sql", "select 1"],
      ["data", "extract", "missing.xlsx"],
      ["md", "to-pdf", "--input", "missing.md"],
    ].map((command) => ({ command })),
  )("rejects execution flags before excluded action work %j", async ({ command }) => {
    const h = harness();
    await expect(h.parse([...command, "--codex-model", "synthetic-model"])).rejects.toMatchObject({
      code: "commander.unknownOption",
      exitCode: 1,
    });
    expect(h.actionEntries).toEqual([]);
    expect(h.stdout.text).toBe("");
    expect(h.stderr.text).toContain("unknown option '--codex-model'");
  });
});

describe("Codex execution source CLI boundaries", () => {
  test.each([[], ["interactive"], ["md", "pdf-profile", "codex"]].map((command) => ({ command })))(
    "help for %j writes to stdout and skips configuration loading",
    ({ command }) =>
      withTempFixtureDir("codex-help", async (cwd) => {
        const result = runCli(["--config", "missing.toml", ...command, "--help"], cwd, {
          CDX_CHORES_CODEX_PATH: "/missing-synthetic-codex",
        });
        expect(result.exitCode).toBe(0);
        expect(result.stderr).toBe("");
        expect(result.stdout.trim()).not.toBe("");
      }),
  );

  test("root rejects execution flags on stderr with a failing exit", () => {
    const result = runCli(["--codex-model", "synthetic-model"], undefined, {
      CDX_CHORES_CODEX_PATH: "/missing-synthetic-codex",
    });
    expect(result.exitCode).not.toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("unknown option '--codex-model'");
  });

  test("excluded leaf rejects execution flags before input processing or file creation", async () => {
    await withTempFixtureDir("codex-scope-rejection-", async (fixtureDir) => {
      const result = runCli(
        ["md", "to-pdf", "--input", "missing.md", "--codex-model", "synthetic-model"],
        fixtureDir,
        { CDX_CHORES_CODEX_PATH: "/missing-synthetic-codex" },
      );
      expect(result.exitCode).not.toBe(0);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("unknown option '--codex-model'");
      expect(await readdir(fixtureDir)).toEqual([]);
    });
  });
});
