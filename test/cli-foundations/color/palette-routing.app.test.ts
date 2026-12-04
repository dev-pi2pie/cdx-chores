import { expect, test } from "bun:test";
import { PassThrough } from "node:stream";
import { stripVTControlCharacters } from "node:util";

import { runCli as runCliInProcess } from "../../../src/command";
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
  let sentEscape = false;
  stdout.on("data", (chunk) => {
    menu += String(chunk);
    if (!sentEscape && menu.includes("Choose a command")) {
      sentEscape = true;
      setImmediate(() => stdin.write("\u001b"));
    }
  });
  const { stderr } = createCapturedRuntime();
  try {
    await runCliInProcess(["node", "cdx-chores"], {
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout,
      stderr: stderr as unknown as NodeJS.WritableStream,
      terminalTheme: "light",
    });
    expect(stderr.text).toBe("");
    expect(menu).toContain("\u001b[30m");
    expect(stripVTControlCharacters(menu)).toContain("Choose a command");
    expect(menu).not.toContain("\u001b]11;");
  } finally {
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

test("preserves a flag-shaped rename prefix and still passes dry-run to the action", () => {
  const result = Bun.spawnSync({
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
        "--color-theme=light", "--dry-run"]);
      `,
    ],
    cwd: REPO_ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(result.exitCode).toBe(0);
  expect(result.stderr.toString()).toBe("");
  expect(JSON.parse(result.stdout.toString())).toMatchObject({
    prefix: "--color-theme=light",
    dryRun: true,
  });
});

test("both version badges preserve plain text and honor per-stream eligibility", async () => {
  const original = process.env.NO_COLOR;
  try {
    delete process.env.NO_COLOR;
    const render = async (args: string[], tty = true) => {
      const { runtime, stdout, stderr } = createCapturedRuntime();
      Object.assign(runtime.stdout, { isTTY: tty });
      Object.assign(runtime.stderr, { isTTY: true });
      await runCliInProcess(["node", "cdx-chores", ...args], runtime);
      expect(stderr.text).toBe("");
      return stdout.text;
    };
    const light = await render(["--version", "--color-theme", "light"]);
    const dark = await render(["--version"]);
    const plain = await render(["--version", "--color-theme=light"], false);
    expect(light).toContain("\u001b[107m");
    expect(light).toContain("\u001b[4mver.");
    expect(light).not.toContain("\u001b[1m");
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
