import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { stripVTControlCharacters } from "node:util";

import { runCli as runCliInProcess } from "../../../src/command";
import * as collector from "../../../src/cli/doctor/collect-terminal-theme";
import * as ghostty from "../../../src/cli/ghostty/palette";
import { createCapturedRuntime, REPO_ROOT, runCli } from "../../helpers/cli-test-utils";

let inheritedLaunchHint: string | undefined;
beforeEach(() => {
  inheritedLaunchHint = process.env.CDX_CHORES_GHOSTTY_LAUNCH_HINT;
  delete process.env.CDX_CHORES_GHOSTTY_LAUNCH_HINT;
});
afterEach(() => {
  if (inheritedLaunchHint === undefined) delete process.env.CDX_CHORES_GHOSTTY_LAUNCH_HINT;
  else process.env.CDX_CHORES_GHOSTTY_LAUNCH_HINT = inheritedLaunchHint;
});

test.skipIf(process.platform === "win32")(
  "a stalled Ghostty file read releases the packaged Node process",
  () => {
    const dir = mkdtempSync(join(tmpdir(), "ghostty-deadline-"));
    try {
      cpSync(join(REPO_ROOT, "dist/esm"), join(dir, "esm"), { recursive: true });
      symlinkSync(join(REPO_ROOT, "node_modules"), join(dir, "node_modules"));
      execFileSync("mkfifo", [join(dir, "stalled")]);
      writeFileSync(
        join(dir, "esm/ghostty-lookup.mjs"),
        `
      import {openSync,writeFileSync} from "node:fs";
      writeFileSync("started", "");
      openSync("stalled", "r");
    `,
      );
      const result = spawnSync(
        "node",
        [
          "--input-type=module",
          "-e",
          `
      import {runCli} from "./esm/index.mjs";
      import {PassThrough} from "node:stream";
      await runCli(["node","cli","doctor","--terminal-theme","--json"],{stdin:Object.assign(new PassThrough(),{isTTY:true})});
    `,
        ],
        {
          cwd: dir,
          env: {
            PATH: process.env.PATH,
            TERM_PROGRAM: "ghostty",
            GHOSTTY_BIN_DIR: "/unused",
            GHOSTTY_SURFACE_ID: "fixture",
          },
          encoding: "utf8",
          timeout: 4000,
        },
      );
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(0);
      expect(existsSync(join(dir, "started"))).toBe(true);
      expect(JSON.parse(result.stdout).palette).toEqual({ theme: "dark", origin: "fallback" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test("Doctor credits the Ghostty hint independently of a palette override", () => {
  for (const hint of ["light", "dark"]) {
    const env = {
      TERM_PROGRAM: "ghostty",
      CDX_CHORES_GHOSTTY_LAUNCH_HINT: hint,
      REX_BLOCK: undefined,
      SSH_CONNECTION: undefined,
      SSH_TTY: undefined,
      TMUX: undefined,
      STY: undefined,
    };
    const args = ["doctor", "--terminal-theme"];
    const text = runCli(args, REPO_ROOT, env);
    expect(text.exitCode).toBe(0);
    expect(text.stdout).toContain(`${hint === "light" ? "Light" : "Dark"} (Ghostty launch hint)`);
    const json = runCli([...args, "--color-theme=auto", "--json"], REPO_ROOT, env);
    expect(json.exitCode).toBe(0);
    expect(JSON.parse(json.stdout)).toEqual({
      theme: hint,
      source: "Ghostty launch hint",
      backgroundColor: null,
      reason: null,
      palette: { theme: hint, origin: "ghostty-launch-hint" },
    });
    const opposite = hint === "light" ? "dark" : "light";
    const forced = runCli([...args, "--json", "--color-theme=" + opposite], REPO_ROOT, env);
    expect(JSON.parse(forced.stdout)).toMatchObject({
      theme: hint,
      source: "Ghostty launch hint",
      palette: { theme: opposite, origin: "explicit" },
    });
  }
});

test("a supplied Light palette styles output while Doctor reports the fixed Dark theme", async () => {
  const read = spyOn(ghostty, "readGhosttyConfiguration").mockResolvedValue("dark");
  const oldNoColor = process.env.NO_COLOR;
  const oldBlock = process.env.REX_BLOCK;
  const oldProgram = process.env.TERM_PROGRAM;
  try {
    process.env.TERM_PROGRAM = "ghostty";
    delete process.env.NO_COLOR;
    delete process.env.REX_BLOCK;
    const invoke = async (...args: string[]) => {
      const { runtime, stdout } = createCapturedRuntime();
      Object.assign(stdout, { isTTY: true, getColorDepth: () => 24 });
      await runCliInProcess(["node", "test", ...args], { ...runtime, terminalTheme: "light" });
      return stdout.text;
    };
    expect(await invoke("--version")).toContain("\u001b[48;2;244;248;252m");
    expect(read).not.toHaveBeenCalled();
    expect(JSON.parse(await invoke("doctor", "--terminal-theme", "--json"))).toMatchObject({
      theme: "dark",
      source: "Ghostty config",
      palette: { theme: "light", origin: "detected" },
    });
    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    read.mockRestore();
    if (oldNoColor !== undefined) process.env.NO_COLOR = oldNoColor;
    if (oldBlock !== undefined) process.env.REX_BLOCK = oldBlock;
    if (oldProgram === undefined) delete process.env.TERM_PROGRAM;
    else process.env.TERM_PROGRAM = oldProgram;
  }
});

class PromptInput extends PassThrough {
  isTTY = true;

  setRawMode(): this {
    return this;
  }
}

class PromptOutput extends PassThrough {
  isTTY = true;
  columns = 80;

  override end(): this {
    // Match process.stdout, which stays writable after the prompt closes its pipe.
    return this;
  }
}

test("auto collects for the destination that will render, and inspection reads once", async () => {
  const read = spyOn(collector, "collectTerminalTheme");
  const noColor = process.env.NO_COLOR;
  const exitCode = process.exitCode;
  try {
    delete process.env.NO_COLOR;
    const render = async (args: string[], out = true, err = false, hint?: "light" | "dark") => {
      const { runtime, stdout, stderr } = createCapturedRuntime();
      Object.assign(stdout, { isTTY: out, getColorDepth: () => 24 });
      Object.assign(stderr, { isTTY: err });
      read.mockClear();
      await runCliInProcess(["node", "test", ...args], { ...runtime, terminalTheme: hint });
      return { out: stdout.text, err: stderr.text, calls: read.mock.calls.length };
    };
    for (const theme of ["light", "dark"] as const) {
      read.mockResolvedValue({ theme, source: "test block" });
      const badge = await render(theme === "light" ? ["--version"] : ["--color-theme=auto", "-V"]);
      expect(badge.calls).toBe(1);
      expect(badge.out).toContain(theme === "light" ? "\u001b[48;2;244;248;252m" : "\u001b[40m");
      const diagnostic = await render(["doctor", "--unknown"], false, true);
      expect(diagnostic.calls).toBe(1);
      expect(diagnostic.err).toContain(theme === "light" ? "\u001b[30merror:" : "\u001b[97merror:");
    }
    expect((await render(["--version"], false, true)).calls).toBe(0);
    expect((await render(["--help"], true, true)).calls).toBe(0);
    const liveOverHint = await render(["--version"], true, false, "light");
    expect(liveOverHint.calls).toBe(1);
    expect(liveOverHint.out).toContain("\u001b[40m");
    for (const flag of ["--color-theme=light", "--color-theme=dark", "--no-color"]) {
      expect((await render([flag, "--version"])).calls).toBe(0);
    }
    process.env.NO_COLOR = "";
    expect((await render(["--version"])).calls).toBe(0);
    for (const flag of ["--color-theme=light", "--no-color", "--color-theme=auto"]) {
      const report = await render(["doctor", flag, "--terminal-theme", "--json"], false, true);
      expect(report.calls).toBe(1);
      expect(JSON.parse(report.out)).toMatchObject({ theme: "dark", source: "test block" });
    }
    delete process.env.NO_COLOR;
    const inspected = await render(["doctor", "--terminal-theme"], true, true);
    expect(inspected.calls).toBe(1);
    expect(inspected.out).toContain("Dark (auto)");
    read.mockResolvedValue(undefined);
    expect((await render(["--version"])).out).toContain("\u001b[40m");
    expect((await render(["--version"], true, false, "light")).out).toContain(
      "\u001b[48;2;244;248;252m",
    );
    // Stop at palette preparation so the routing check never starts a benchmark.
    read.mockRejectedValueOnce(new Error("benchmark stderr reader"));
    const benchmark = await render(["codex-bench", "--json"], false, true);
    expect(benchmark.calls).toBe(1);
    expect(benchmark.err).toBe("benchmark stderr reader\n");
  } finally {
    read.mockRestore();
    process.exitCode = exitCode ?? 0;
    if (noColor === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = noColor;
  }
});

test("a standard subcommand and the interactive menu use the same Light evidence", async () => {
  const command = Bun.spawnSync({
    cmd: [
      process.execPath,
      "-e",
      'import { runCli } from "./src/command.ts"; process.stderr.isTTY = true; await runCli(["node", "cdx-chores", "doctor", "--unknown"], { terminalTheme: "light" });',
    ],
    cwd: REPO_ROOT,
    env: { ...process.env, NO_COLOR: undefined },
    stderr: "pipe",
  });
  const diagnostic = command.stderr.toString();
  expect(command.exitCode).toBe(1);
  expect(diagnostic).toContain("\u001b[30merror:");

  const stdin = new PromptInput();
  const stdout = new PromptOutput();
  const original = process.env.NO_COLOR;
  delete process.env.NO_COLOR;
  let menu = "";
  let sentEnter = false;
  let sentEscape = false;
  stdout.on("data", (chunk) => {
    menu += String(chunk);
    if (!sentEnter && menu.includes("Preview and convert tabular data")) {
      sentEnter = true;
      setImmediate(() => stdin.write("\r"));
    }
    if (!sentEscape && menu.includes("Choose a data command")) {
      sentEscape = true;
      setImmediate(() => stdin.write("\u001b"));
    }
  });
  const { stderr } = createCapturedRuntime();
  const read = spyOn(collector, "collectTerminalTheme").mockImplementation(async () => {
    stdin.write("\u001b[B");
    return { theme: "light", source: "test block" };
  });
  try {
    await runCliInProcess(["node", "cdx-chores"], {
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout,
      stderr: stderr as unknown as NodeJS.WritableStream,
    });
    expect(stderr.text).toBe("");
    expect(menu).toContain("\u001b[30m");
    expect(stripVTControlCharacters(menu)).toContain("Choose a command");
    expect(sentEnter && sentEscape).toBe(true);
    expect(menu).not.toContain("\u001b]11;");
    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    read.mockRestore();
    if (original !== undefined) process.env.NO_COLOR = original;
    stdin.destroy();
    stdout.destroy();
  }
});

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
    const dark = await render(["--version"]);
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
