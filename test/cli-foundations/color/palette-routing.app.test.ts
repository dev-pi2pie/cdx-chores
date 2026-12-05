import { expect, spyOn, test } from "bun:test";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Socket } from "node:net";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { stripVTControlCharacters } from "node:util";

import { runCli as runCliInProcess } from "../../../src/command";
import * as collector from "../../../src/cli/doctor/collect-terminal-theme";
import { createCapturedRuntime, REPO_ROOT, runCli } from "../../helpers/cli-test-utils";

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

test.skipIf(process.platform === "win32")(
  "interrupting the badge's pending reader exits before rendering",
  async () => {
    // The managed suite's temporary directory can exceed the Unix socket path limit.
    const dir = await mkdtemp("/tmp/cdx-badge-");
    const server = createServer();
    const path = join(dir, "s");
    let peer: Socket | undefined;
    let output = "";
    try {
      server.listen(path);
      await once(server, "listening");
      const child = Bun.spawn([process.execPath, join(REPO_ROOT, "src/bin.ts"), "--version"], {
        env: {
          ...process.env,
          REX_BLOCK: "block:00000000-0000-0000-0000-000000000001",
          REX_SERVER: path,
          NO_COLOR: undefined,
          TMUX: undefined,
          STY: undefined,
        },
        terminal: {
          data(_terminal, bytes) {
            output += Buffer.from(bytes).toString();
          },
        },
        timeout: 4500,
      });
      server.once("connection", (socket) => {
        peer = socket;
        child.kill("SIGINT");
      });
      try {
        expect(await child.exited).toBe(130);
        expect(output).toContain("Operation cancelled.");
        expect(output).not.toContain("cdx-chores");
      } finally {
        child.terminal?.close();
      }
    } finally {
      peer?.destroy();
      await new Promise<void>((done) => server.close(() => done()));
      await rm(dir, { recursive: true, force: true });
    }
  },
);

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
    expect(inspected.out).toContain("Dark (detected)");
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
