import { expect, spyOn, test } from "bun:test";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";

import { runCli as runCliInProcess } from "../../../src/command";
import { CliError } from "../../../src/cli/errors";
import * as collector from "../../../src/cli/terminal-theme/collect";
import {
  createCapturedRuntime,
  REPO_ROOT,
  runCli,
  withTempFixtureDir,
} from "../../helpers/cli-test-utils";

async function runWithLightReader(
  args: string[],
  options: {
    cwd?: string;
    stdoutTty?: boolean;
    stderrTty?: boolean;
    noColor?: boolean;
    colorEnabled?: boolean;
  } = {},
) {
  const lookup = spyOn(collector, "collectTerminalTheme").mockResolvedValue({
    theme: "light",
    source: "test reader",
  });
  const noColor = process.env.NO_COLOR;
  const exitCode = process.exitCode;
  try {
    if (options.noColor) process.env.NO_COLOR = "";
    else delete process.env.NO_COLOR;
    const { runtime, stdout, stderr } = createCapturedRuntime({
      cwd: options.cwd,
      colorEnabled: options.colorEnabled,
    });
    Object.assign(stdout, { isTTY: options.stdoutTty ?? true, getColorDepth: () => 24 });
    Object.assign(stderr, { isTTY: options.stderrTty ?? true });
    await runCliInProcess(["node", "cdx-chores", ...args], runtime);
    return { calls: lookup.mock.calls.length, stdout: stdout.text, stderr: stderr.text };
  } finally {
    lookup.mockRestore();
    process.exitCode = exitCode ?? 0;
    if (noColor === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = noColor;
  }
}

test("plain conversion on a terminal skips the reader", async () => {
  await withTempFixtureDir("palette-routing", async (cwd) => {
    await Bun.write(join(cwd, "sample.csv"), "name\nhello\n");
    const result = await runWithLightReader(["data", "csv-to-json", "-i", "sample.csv"], { cwd });
    expect(result).toEqual({ calls: 0, stdout: "Wrote JSON: sample.json\nRows: 1\n", stderr: "" });
    expect(await Bun.file(join(cwd, "sample.json")).json()).toEqual([{ name: "hello" }]);
  });
});

test("saved no-color and the command line independently suppress direct preview styling", () =>
  withTempFixtureDir("preview-style", async (cwd) => {
    await Bun.write(join(cwd, "rows.csv"), "name\nsample\n");
    const file = join(cwd, "prefs.json");
    const args = ["data", "preview", "rows.csv", "--no-auto-config", "--config=prefs.json"];
    await Bun.write(file, '{"cli":{"no-color":false}}');
    const styled = await runWithLightReader(args, { cwd });
    expect(styled.stdout).toContain("\x1b[");
    const plain = stripVTControlCharacters(styled.stdout);
    expect(plain).toContain("sample");
    expect((await runWithLightReader(["--no-color", ...args], { cwd })).stdout).toBe(plain);
    await Bun.write(file, '{"cli":{"no-color":true}}');
    expect((await runWithLightReader(args, { cwd })).stdout).toBe(plain);
  }));

test("plain stdout can coexist with a palette-sensitive stderr diagnostic", async () => {
  const invalid = await runWithLightReader(["data", "csv-to-json"], { stdoutTty: false });
  expect(invalid.calls).toBe(1);
  expect(invalid.stdout).toBe("");
  expect(invalid.stderr).toContain("\u001b[30merror:");
  await withTempFixtureDir("palette-rename", async (cwd) => {
    await Bun.write(join(cwd, "sample.csv"), "name\nhello\n");
    const rename = ["rename", "file", "sample.csv", "--dry-run"];
    const options = { cwd, stdoutTty: false };
    expect((await runWithLightReader(rename, options)).calls).toBe(0);
    const warning = await runWithLightReader(
      [...rename, "--codex-images-timeout-ms", "15000"],
      options,
    );
    expect(warning.calls).toBe(1);
    expect(warning.stderr).toContain("\u001b[30mWarning:");
    expect(warning.stdout).toContain("Dry run only.");
    expect(warning.stdout).toBe(stripVTControlCharacters(warning.stdout));
  });
});

test("cancelled palette lookup preserves exit 130 for version and parser diagnostics", async () => {
  const lookup = spyOn(collector, "collectTerminalTheme").mockRejectedValue(
    new CliError("Operation cancelled.", { code: "PROCESS_CANCELLED", exitCode: 130 }),
  );
  const noColor = process.env.NO_COLOR;
  const exitCode = process.exitCode;
  try {
    delete process.env.NO_COLOR;
    for (const arg of ["--version", "--invalid"]) {
      const { runtime, stdout, stderr } = createCapturedRuntime();
      Object.assign(stdout, { isTTY: true });
      Object.assign(stderr, { isTTY: true });
      process.exitCode = 0;
      await runCliInProcess(["node", "cdx-chores", arg], runtime);
      expect(process.exitCode).toBe(130);
      expect(stderr.text).toBe("Operation cancelled.\n");
    }
  } finally {
    lookup.mockRestore();
    process.exitCode = exitCode ?? 0;
    if (noColor === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = noColor;
  }
});

test("only an automatic styled version badge needs a reader", async () => {
  const badge = await runWithLightReader(["--version"]);
  expect(badge.calls).toBe(1);
  expect(badge.stdout).toContain("\u001b[48;2;244;248;252m");
  expect((await runWithLightReader(["--version"], { stdoutTty: false })).calls).toBe(0);
  expect((await runWithLightReader(["--version", "--no-color"])).calls).toBe(0);
  expect((await runWithLightReader(["--version", "--color-theme=dark"])).calls).toBe(0);
});

test("Doctor configuration prepares only styled auto text for stdout", () =>
  withTempFixtureDir("doctor-config-palette", async (cwd) => {
    await Bun.write(join(cwd, "invalid.toml"), "[codex-bench]\nruns = 0");
    const args = ["--no-auto-config", "--config", "invalid.toml", "doctor", "config"];
    const light = await runWithLightReader(args, { cwd, stderrTty: false });
    expect(light.calls).toBe(1);
    expect(light.stdout).toContain("\x1b[30minvalid");
    expect(light.stdout).toContain("\x1b[30mCONFIG_INVALID");
    expect(light.stdout).toContain("\x1b[2minherited");
    const dark = await runWithLightReader(["--color-theme=dark", ...args], { cwd });
    expect(dark.calls).toBe(0);
    expect(dark.stdout).toContain("\x1b[97minvalid");
    for (const result of [
      await runWithLightReader(args, { cwd, stdoutTty: false }),
      await runWithLightReader(args, { cwd, noColor: true }),
    ]) {
      expect(result.calls).toBe(0);
      expect(result.stdout).toBe(stripVTControlCharacters(light.stdout));
    }
    const suppressed = await runWithLightReader(["--no-color", ...args], { cwd });
    expect(suppressed.calls).toBe(0);
    expect(suppressed.stdout).toBe(stripVTControlCharacters(suppressed.stdout));
    expect(suppressed.stdout).toMatch(/no-color\s+true \(CLI flag\)/);
    const json = await runWithLightReader([...args, "--json"], { cwd });
    expect(json.calls).toBe(0);
    expect(JSON.parse(json.stdout).configuration.status).toBe("invalid");
  }));

test("file color suppression skips styling probes while false respects each stream and runtime", () =>
  withTempFixtureDir("file-color", async (cwd) => {
    const file = join(cwd, "prefs.toml");
    const selector = ["--config", "prefs.toml", "--no-auto-config"];
    const inspect = [...selector, "doctor", "config"];
    const error = ["interactive", ...selector];
    const settings = (value: boolean) =>
      Bun.write(file, "[cli]\nno-color=" + value + "\n[interactive]\ncodex-speed=0");
    await settings(true);
    for (const args of [inspect, error]) {
      const plain = await runWithLightReader(args, { cwd });
      expect(plain.calls).toBe(0);
      expect(plain.stdout + plain.stderr).not.toContain("\x1b");
    }
    await settings(false);
    const output = await runWithLightReader(inspect, { cwd, stderrTty: false });
    expect(output.calls).toBe(1);
    expect(output.stdout).toContain("\x1b[30minvalid");
    const diagnostic = await runWithLightReader(error, { cwd, stdoutTty: false });
    expect(diagnostic.calls).toBe(1);
    expect(diagnostic.stderr).toContain("\x1b[30merror:");
    for (const options of [{ noColor: true }, { colorEnabled: false }, { stderrTty: false }]) {
      const plain = await runWithLightReader(error, { cwd, ...options });
      expect(plain.calls).toBe(0);
      expect(plain.stderr).toBe(stripVTControlCharacters(diagnostic.stderr));
    }
  }));

test("redirected Doctor inspection still uses the reader with an explicit palette", async () => {
  const doctor = await runWithLightReader(
    ["--color-theme=DaRk", "doctor", "--terminal-theme", "--json"],
    { stdoutTty: false, stderrTty: false },
  );
  expect(doctor.calls).toBe(1);
  expect(JSON.parse(doctor.stdout)).toMatchObject({
    theme: "light",
    source: "test reader",
    palette: { theme: "dark", origin: "explicit" },
  });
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
  for (const prefix of ["--color-theme=light", "--no-config", "--no-auto-config", "--config"]) {
    const result = runRenameWithRecorder([prefix, "--dry-run"]);
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toBe("");
    expect(JSON.parse(result.stdout.toString())).toMatchObject({ prefix, dryRun: true });
  }
});

test("path and color switches leave the following word available as a rename prefix", () => {
  const result = runRenameWithRecorder(["--abs", "--no-color", "sample", "--dry-run"]);
  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout.toString())).toMatchObject({ prefix: "sample", dryRun: true });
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
