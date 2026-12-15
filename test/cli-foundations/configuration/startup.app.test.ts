import { expect, spyOn, test } from "bun:test";
import { link, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Command } from "commander";
import { registerCliCommands } from "../../../src/cli/commands";
import { prepareConfiguration } from "../../../src/cli/program/configuration";
import { runCli as invoke } from "../../../src/command";
import * as interactive from "../../../src/cli/interactive";
import * as actions from "../../../src/cli/actions";
import * as hints from "../../../src/cli/terminal-theme/ghostty/hint";
import type { CliRuntime } from "../../../src/cli/types";
import { createCapturedRuntime, runCli, withTempFixtureDir } from "../../helpers/cli-test-utils";

test("bare and explicit Interactive share startup, CLI overrides omit defaults and auto restores detection", () =>
  withTempFixtureDir("config-menu", async (cwd) => {
    const path = join(cwd, "named.toml");
    const configure = (display: string) =>
      writeFile(
        path,
        '[cli]\ncolor-theme="light"\n' +
          display +
          '\n[interactive]\ncodex-model="File"\ncodex-timeout="2M"\nsession-retention="archive"',
      );
    const calls: CliRuntime[] = [];
    const hint = spyOn(hints, "ghosttyLaunchHint").mockReturnValue(undefined);
    const menu = spyOn(interactive, "runInteractiveMode").mockImplementation(async (runtime) => {
      calls.push(runtime);
    });
    const exitCode = process.exitCode;
    try {
      for (const args of [
        [],
        ["interactive"],
        ["--color-theme", "AUTO", "interactive", "--codex-model", "CLI", "--no-color", "--abs"],
        ["--no-color", "--absolute"],
      ]) {
        await configure(
          args.includes("--no-color")
            ? 'no-color=false\npath-style="relative"'
            : 'no-color=true\npath-style="absolute"',
        );
        const { runtime, stderr } = createCapturedRuntime({ cwd });
        await invoke(
          ["node", "cdx-chores", "--no-auto-config", "--config", "named.toml", ...args],
          {
            ...runtime,
            displayPathStyle: undefined,
            stdin: { isTTY: true } as NodeJS.ReadStream,
          },
        );
        expect(stderr.text).toBe("");
      }
      expect(calls).toHaveLength(4);
      for (const [runtime, , options] of menu.mock.calls) {
        expect(runtime.colorEnabled).toBe(false);
        expect(runtime.displayPathStyle).toBe("absolute");
        const settings = runtime.configuration!.sections.interactive.effective!;
        expect(options?.codexExecution).toMatchObject({
          model: settings["codex-model"]!.value,
          sessionRetention: settings["session-retention"]!.value,
          reasoningEffort: "low",
        });
        expect(options).toMatchObject({ codexTimeoutMs: settings["codex-timeout"]!.value });
      }
      expect(calls[0]!.configuration).toEqual(calls[1]!.configuration);
      expect(calls[0]!.configuration?.sections.cli.effective).toMatchObject({
        "no-color": { source: "explicit", value: true },
        "path-style": { source: "explicit", value: "absolute" },
      });
      expect(calls[0]!.palette).toEqual({ theme: "light", origin: "explicit" });
      expect(calls[2]!.palette).toEqual({ theme: "dark", origin: "fallback" });
      expect(calls[2]!.configuration?.sections.cli.effective).toMatchObject({
        "color-theme": { value: "auto", source: "cli" },
        "no-color": { value: true, source: "cli" },
        "path-style": { value: "absolute", source: "cli" },
      });
      expect(calls[3]!.configuration?.sections.cli.effective).toMatchObject({
        "no-color": { value: true, source: "cli" },
        "path-style": { value: "absolute", source: "cli" },
      });
      expect(calls[2]!.configuration?.sections.interactive.effective).toMatchObject({
        "codex-model": { source: "cli", value: "CLI" },
        "codex-timeout": { source: "explicit", value: 120000 },
        "session-retention": { source: "explicit", value: "archive" },
      });
    } finally {
      menu.mockRestore();
      hint.mockRestore();
      process.exitCode = exitCode ?? 0;
    }
  }));

test("a helper error leaves display preferences active for other commands and benchmarks", () =>
  withTempFixtureDir("config-palette", async (cwd) => {
    await writeFile(
      join(cwd, "prefs.toml"),
      '[cli]\ncolor-theme="light"\nno-color=true\npath-style="absolute"\ncodex-speed="bad"',
    );
    for (const path of [["font", "list"], ["codex-bench"]]) {
      const { runtime } = createCapturedRuntime({ cwd });
      const program = new Command();
      registerCliCommands(program, runtime);
      const command = path.reduce(
        (parent, name) => parent.commands.find((cmd) => cmd.name() === name)!,
        program,
      );
      await prepareConfiguration(runtime, command, {
        files: { mode: "explicit", path: "prefs.toml" },
      });
      expect(runtime.configuration?.status).toBe("invalid");
      expect(runtime.colorEnabled).toBe(false);
      expect(runtime.displayPathStyle).toBe("absolute");
      expect(runtime.palette).toEqual({ theme: "light", origin: "explicit" });
    }
  }));

test("invalid automatic files block work before writes while recovery and explicit modes remain usable", () =>
  withTempFixtureDir("config-mode", async (cwd) => {
    const env = { XDG_CONFIG_HOME: join(cwd, "profile") };
    await mkdir(env.XDG_CONFIG_HOME);
    await writeFile(join(env.XDG_CONFIG_HOME, "cdx-chores.json"), "{broken");
    await writeFile(join(cwd, "rows.csv"), "name\nsample\n");
    await writeFile(join(cwd, "named.jsonc"), '{"interactive":{"invalid":true},}');
    const args = ["data", "csv-to-json", "-i", "rows.csv"];
    for (const flags of [[], ["--config=named.jsonc"]]) {
      const blocked = runCli([...flags, ...args], cwd, env);
      expect(blocked.exitCode).toBe(2);
      expect(blocked.stderr).toContain("cdx-chores.json");
      if (!flags.length)
        expect(blocked.stderr).toContain("Run `cdx-chores doctor config` for details.");
      expect(await Bun.file(join(cwd, "rows.json")).exists()).toBe(false);
    }
    for (const recovery of [
      ["--help"],
      ["--version"],
      ["--no-auto-config", "--config=named.jsonc", ...args],
      ["--no-config", "rename", "file", "rows.csv", "--dry-run"],
    ]) {
      expect(runCli(recovery, cwd, env).exitCode).toBe(0);
    }
    expect(await Bun.file(join(cwd, "rows.json")).exists()).toBe(true);
  }));

test("the Doctor hint preserves the selectors needed to reproduce a masked format conflict", () =>
  withTempFixtureDir("config-recovery", async (root) => {
    const cwd = join(root, "work");
    await mkdir(cwd);
    const env = { XDG_CONFIG_HOME: join(root, "profile") };
    const project = join(cwd, "cdx-chores.json");
    await writeFile(project, "{}");
    await link(project, join(root, "private.toml"));
    const flags = ["--config", "../private.toml"];
    const result = runCli(["rename", "file", "rows.csv", "--dry-run", ...flags], cwd, env);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("One file selected with different formats");
    expect(result.stderr).toContain("Run `cdx-chores doctor config` with the same `--config` file");
    expect(result.stderr).not.toContain("--no-auto-config");
    expect(result.stderr).not.toContain("private.toml");
    expect(result.stderr).not.toContain(root);
    const doctor = ["doctor", "config", "--json"];
    expect(runCli(doctor, cwd, env).exitCode).toBe(0);
    const inspection = runCli([...doctor, ...flags], cwd, env);
    expect(inspection.exitCode).toBe(2);
    expect(JSON.parse(inspection.stdout).configuration.issues).toMatchObject([
      { code: "CONFIG_FORMAT_CONFLICT" },
    ]);
  }));

test("only top-level Doctor can inspect a broken file without being blocked", () =>
  withTempFixtureDir("config-doctor", async (cwd) => {
    await writeFile(join(cwd, "broken.json"), "{");
    const doctor = spyOn(actions, "actionDoctor").mockResolvedValue(undefined);
    const exitCode = process.exitCode;
    try {
      const { runtime, stderr } = createCapturedRuntime({ cwd });
      const args = ["node", "cdx-chores", "--no-auto-config", "--config", "broken.json"];
      await invoke([...args, "doctor"], runtime);
      expect(doctor).toHaveBeenCalledTimes(1);
      expect(doctor.mock.calls[0]?.[0].configuration?.status).toBe("invalid");
      expect(stderr.text).toBe("");
      await invoke([...args, "data", "duckdb", "doctor"], runtime);
      expect(process.exitCode).toBe(2);
      expect(stderr.text).toContain("broken.json");
      expect(stderr.text).toContain("with the same `--config` file and `--no-auto-config`");
    } finally {
      doctor.mockRestore();
      process.exitCode = exitCode ?? 0;
    }
  }));

test("the blocking diagnostic selects the relevant issue for an alias and masks external paths", () =>
  withTempFixtureDir("config-error", async (root) => {
    const cwd = join(root, "work");
    await mkdir(cwd);
    const env = { HOME: cwd, USERPROFILE: cwd, APPDATA: cwd, XDG_CONFIG_HOME: cwd };
    await writeFile(
      join(root, "private.toml"),
      '[interactive]\nwrong="hidden"\n[cli]\ncodex-speed="hidden"',
    );
    const result = runCli(
      ["--absolute", "--config", "../private.toml", "batch-rename", ".", "--dry-run"],
      cwd,
      env,
    );
    expect(result.exitCode).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("<external>");
    expect(result.stderr).toContain("codex-speed");
    expect(result.stderr).not.toMatch(/private\.toml|hidden|interactive/);
    expect(result.stderr).not.toContain(root);
  }));
