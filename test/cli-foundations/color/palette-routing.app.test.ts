import { expect, test } from "bun:test";
import { stripVTControlCharacters } from "node:util";

import { runCli as runCliInProcess } from "../../../src/command";
import { createCapturedRuntime, REPO_ROOT, runCli } from "../../helpers/cli-test-utils";

test("global theme validation applies before the menu and version fast path", () => {
  for (const args of [["--color-theme=sepia"], ["--version", "--color-theme"]]) {
    const result = runCli(args);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toStartWith("error: option '--color-theme <theme>'");
    expect(result.stderr).toContain("Usage:");
  }
  expect(runCli(["--help"]).stdout).toContain("--color-theme <theme>");
});

function runRenameWithRecorder(args: string[]) {
  return Bun.spawnSync({
    cmd: [
      process.execPath,
      "-e",
      `
      import { mock } from "bun:test";
      const actions = await import("./src/cli/actions/index.ts");
      mock.module("./src/cli/actions/index.ts", () => ({
        ...actions,
        actionRenameFile: async (_runtime, options) => console.log(JSON.stringify(options)),
      }));
      const { runCli } = await import("./src/command.ts");
      await runCli(["node", "cdx-chores", "rename", "file", "sample.txt", "--prefix",
        ...${JSON.stringify(args)}]);
      `,
    ],
    cwd: REPO_ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
}

test("preserves a flag-shaped rename prefix and still passes dry-run to the action", () => {
  const result = runRenameWithRecorder(["--color-theme=light", "--dry-run"]);
  expect(result.exitCode).toBe(0);
  expect(result.stderr.toString()).toBe("");
  expect(JSON.parse(result.stdout.toString())).toMatchObject({
    prefix: "--color-theme=light",
    dryRun: true,
  });
});

test("a version request in the rename prefix position still exits without invoking the action", () => {
  const result = runRenameWithRecorder(["--version"]);
  expect(result.exitCode).toBe(0);
  expect(result.stderr.toString()).toBe("");
  expect(result.stdout.toString()).toMatch(/^ cdx-chores ver\./u);
});

test("an existing global flag still leaves a missing required rename prefix invalid", () => {
  const result = runRenameWithRecorder(["--no-color"]);
  expect(result.exitCode).toBe(1);
  expect(result.stdout.toString()).toBe("");
  expect(result.stderr.toString()).toContain("option '--prefix <value>' argument missing");
});

test("an empty injected argv still follows the no-argument non-TTY route", () => {
  const result = Bun.spawnSync({
    cmd: [process.execPath, "-e", 'import { runCli } from "./src/command.ts"; await runCli([]);'],
    cwd: REPO_ROOT,
    stdin: "ignore",
    stderr: "pipe",
  });
  expect(result.exitCode).toBe(2);
  expect(result.stderr.toString()).toContain("interactive mode requires a TTY");
});

test("both version badges preserve plain text and honor per-stream eligibility", async () => {
  const original = process.env.NO_COLOR;
  try {
    delete process.env.NO_COLOR;
    const render = async (args: string[], tty = true, depth = 24) => {
      const { runtime, stdout, stderr } = createCapturedRuntime();
      Object.assign(runtime.stdout, { isTTY: tty, getColorDepth: () => depth });
      Object.assign(runtime.stderr, { isTTY: true });
      await runCliInProcess(["node", "cdx-chores", ...args], runtime);
      expect(stderr.text).toBe("");
      return stdout.text;
    };
    const light = await render(["--version", "--color-theme", "light"]);
    const dark = await render(["--version", "--color-theme=dark"]);
    const plain = await render(["--version", "--color-theme=light"], false);
    expect(light).toContain("\u001b[48;2;244;248;252m");
    expect(light).toContain("\u001b[1mcdx-chores");
    expect(light).toContain("\u001b[38;2;0;90;156m");
    expect(light).toContain("\u001b[1m\u001b[3mver.");
    expect(light).not.toContain("\u001b[30m");
    expect(light).not.toContain("\u001b[107m");
    const indexed = await render(["--version", "--color-theme=light"], true, 8);
    expect(indexed).toContain("\u001b[48;5;255m");
    expect(indexed).toContain("\u001b[38;5;25m");
    const limited = await render(["--version", "--color-theme=light"], true, 4);
    expect(limited).toContain("\u001b[7m");
    expect(stripVTControlCharacters(indexed)).toBe(plain);
    expect(stripVTControlCharacters(limited)).toBe(plain);
    expect(dark).toContain("\u001b[40m");
    expect(dark).toContain("\u001b[97mcdx-chores");
    expect(dark).toContain("\u001b[96mver.");
    expect(stripVTControlCharacters(light)).toBe(plain);
    expect(stripVTControlCharacters(dark)).toBe(plain);
    expect(await render(["--version", "--color-theme=light", "--no-color"])).toBe(plain);
    process.env.NO_COLOR = "";
    expect(await render(["--version", "--color-theme=light"])).toBe(plain);
  } finally {
    if (original === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = original;
  }
});
