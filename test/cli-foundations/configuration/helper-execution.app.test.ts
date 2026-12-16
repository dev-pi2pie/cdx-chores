import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Command } from "commander";
import { runCli } from "../../../src/command";
import * as actions from "../../../src/cli/actions";
import { registerRenameCommands } from "../../../src/cli/commands/rename";
import { prepareConfiguration } from "../../../src/cli/program/configuration";
import { createCapturedRuntime, REPO_ROOT, withTempFixtureDir } from "../../helpers/cli-test-utils";
import {
  sdkRecorderPreload,
  type SdkRecorder,
  withSdkRecorder,
} from "../../codex-adapters/direct/fixtures/sdk-recorder";

const cli = join(REPO_ROOT, "src/bin.ts");

function launcher({ cwd, env }: SdkRecorder) {
  const rpc = join(import.meta.dir, "fixtures/retention-rpc.ts");
  return (file: string, ...args: string[]) => {
    const result = spawnSync(
      process.execPath,
      ["--no-env-file", "--preload", sdkRecorderPreload, "--preload", rpc, file, ...args],
      { cwd, env: env(), encoding: "utf8", stdio: "pipe", timeout: 10_000 },
    );
    expect(result.status, result.stderr).toBe(0);
    return result;
  };
}

test("the SDK receives shared defaults, menu overrides and explicit flags", async () => {
  await withSdkRecorder(
    async (recorder) => {
      const { cwd, readArgs, readTimeouts } = recorder;
      await writeFile(
        join(cwd, "cdx-chores.toml"),
        `[interactive]
codex-model = "Menu"
codex-speed = "standard"
codex-timeout = "57s"
session-retention = "archive"
[cli]
codex-model = "Direct"
codex-reasoning-effort = "HIGH"
codex-provider = "Company"
codex-timeout = "35s"
session-retention = "delete"
[codex-bench]
codex-provider = "Benchmark"
codex-reasoning-effort = "low"
session-retention = "keep"
`,
      );
      await writeFile(join(cwd, "rows.csv"), "value\n1\n");
      const menu = join(import.meta.dir, "fixtures/interactive-query.ts");
      const run = launcher(recorder);
      const report = JSON.parse(run(cli, "doctor", "config", "--json").stdout).configuration
        .sections;
      const direct = report.cli.effective;
      const query = ["data", "query", "codex", "rows.csv", "--intent", "Count rows", "--print-sql"];
      expect(run(cli, ...query).stderr).toContain("fixture RPC thread/delete fixture-thread");
      expect(
        run(cli, ...query, "--codex-model", "CLI", "--session-retention", "keep").stderr,
      ).not.toContain("fixture RPC");
      const bare = run(menu);
      expect(bare.stderr).toContain("Codex session retention: archive (project)");
      expect(bare.stderr).toContain("fixture RPC thread/archive fixture-thread");
      const explicit = run(
        menu,
        "interactive",
        "--codex-model",
        "Override",
        "--session-retention",
        "keep",
        "--codex-timeout",
        "40s",
      );
      expect(explicit.stderr).toContain("Codex session retention: keep (CLI)");
      expect(explicit.stderr).not.toContain("fixture RPC");
      expect(readTimeouts()).toEqual([35000, 35000, 57000, 40000]);
      const calls = readArgs();
      expect(calls).toHaveLength(4);
      const models = calls.map((args) => args[args.indexOf("--model") + 1]);
      expect(models).toEqual([
        direct["codex-model"].value,
        "CLI",
        report.interactive.effective["codex-model"].value,
        "Override",
      ]);
      for (const args of calls.slice(0, 2)) {
        expect(args).toContain('model_provider="Company"');
        expect(args).toContain('model_reasoning_effort="high"');
        expect(args.join(" ")).not.toContain("service_tier");
      }
      for (const args of calls.slice(2)) {
        expect(args).toContain('service_tier="default"');
        expect(args).toContain('model_reasoning_effort="high"');
        expect(args).toContain('model_provider="Company"');
      }
    },
    JSON.stringify({
      sql: "select count(*) as total from file",
      reasoning_summary: "Counts rows.",
    }),
  );
}, 25_000);

test("named preferences retain automatic helper settings only in combined mode", async () => {
  await withSdkRecorder(
    async (recorder) => {
      const { cwd } = recorder;
      const user = join(recorder.env().HOME!, ".config");
      await mkdir(user);
      await writeFile(
        join(user, "cdx-chores.json"),
        '{"cli":{"codex-provider":"personal","session-retention":"delete"}}',
      );
      await writeFile(
        join(cwd, "cdx-chores.toml"),
        '[cli]\nsession-retention="archive"\n[interactive]\ncodex-provider="project-menu"',
      );
      await writeFile(
        join(cwd, "named.toml"),
        '[cli]\ncodex-model="direct"\n[interactive]\ncodex-model="menu"\n[codex-bench]\nsession-retention="delete"',
      );
      await writeFile(join(cwd, "rows.csv"), "value\n1\n");
      const run = launcher(recorder);
      const menu = join(import.meta.dir, "fixtures/interactive-query.ts");
      const query = ["data", "query", "codex", "rows.csv", "--intent", "Count rows", "--print-sql"];
      const named = ["--config", "named.toml"];
      const isolated = ["--no-auto-config", ...named];
      expect(run(cli, ...named, ...query).stderr).toContain("fixture RPC thread/archive");
      expect(run(menu, ...named).stderr).toContain("fixture RPC thread/archive");
      expect(run(cli, ...isolated, ...query).stderr).not.toContain("fixture RPC");
      expect(run(menu, "interactive", ...isolated).stderr).not.toContain("fixture RPC");
      const calls = recorder.readArgs();
      expect(calls.map((args) => args[args.indexOf("--model") + 1])).toEqual([
        "direct",
        "menu",
        "direct",
        "menu",
      ]);
      expect(calls[0]).toContain('model_provider="personal"');
      expect(calls[1]).toContain('model_provider="project-menu"');
      for (const args of calls.slice(2)) expect(args.join(" ")).not.toContain("model_provider");
    },
    JSON.stringify({
      sql: "select count(*) as total from file",
      reasoning_summary: "Counts rows.",
    }),
  );
}, 25000);

test("direct header suggestions ignore shared helper settings and errors", async () => {
  await withSdkRecorder(
    async (recorder) => {
      const run = launcher(recorder);
      await writeFile(
        join(recorder.cwd, "rows.csv"),
        "column_1,column_2\n1001,active\n1002,paused\n",
      );
      for (const speed of ["fast", "invalid"]) {
        await writeFile(
          join(recorder.cwd, "cdx-chores.toml"),
          `[cli]\ncodex-provider="Other"\nsession-retention="delete"\ncodex-speed="${speed}"`,
        );
        const result = run(
          cli,
          "data",
          "query",
          "rows.csv",
          "--codex-suggest-headers",
          "--write-header-mapping",
          speed + ".json",
        );
        expect(result.stdout).toContain("column_1 -> id");
        expect(result.stderr).not.toContain("fixture RPC");
      }
      expect(recorder.readArgs()).toHaveLength(2);
      for (const args of recorder.readArgs())
        expect(args.join(" ")).not.toMatch(/model_provider|service_tier/);
    },
    JSON.stringify({
      suggestions: [
        { from: "column_1", to: "id" },
        { from: "column_2", to: "status" },
      ],
    }),
  );
}, 25_000);

test("batch-rename sends the shared Doctor settings to the document analyzer", async () => {
  await withSdkRecorder(
    async (recorder) => {
      const run = launcher(recorder);
      await mkdir(join(recorder.cwd, "docs"));
      await writeFile(join(recorder.cwd, "docs", "notes.md"), "# Weekly report\nProject notes.");
      await writeFile(
        join(recorder.cwd, "cdx-chores.toml"),
        '[cli]\ncodex-model="Shared"\ncodex-timeout="55s"\n[interactive]\ncodex-model="Menu"',
      );
      const settings = JSON.parse(run(cli, "doctor", "config", "--json").stdout).configuration
        .sections.cli.effective;
      run(cli, "batch-rename", "docs", "--codex-docs", "--dry-run");
      const [args] = recorder.readArgs();
      expect(args?.[args.indexOf("--model") + 1]).toBe(settings["codex-model"].value);
      expect(recorder.readTimeouts()).toEqual([55000]);
    },
    JSON.stringify({ suggestions: [{ filename: "notes.md", title: "Weekly report" }] }),
  );
}, 15000);

test("rename batch and its alias preserve consent and scoped timeouts", () =>
  withTempFixtureDir("helper-alias", async (cwd) => {
    await writeFile(
      join(cwd, "test.toml"),
      '[cli]\ncodex-timeout="2m"\nsession-retention="archive"\ncodex-model="Photo"',
    );
    const doctor = createCapturedRuntime({ cwd });
    await runCli(
      [
        "node",
        "cdx-chores",
        "--no-auto-config",
        "--config",
        "test.toml",
        "doctor",
        "config",
        "--json",
      ],
      doctor.runtime,
    );
    const reported = JSON.parse(doctor.stdout.text).configuration.sections.cli.effective;
    expect(reported["codex-timeout"].value).toBe("2m");
    for (const path of [["rename", "batch"], ["batch-rename"]]) {
      const program = new Command().exitOverride();
      const { runtime } = createCapturedRuntime({ cwd });
      program.hook("preAction", (_, command) =>
        prepareConfiguration(runtime, command, { files: { mode: "explicit", path: "test.toml" } }),
      );
      let called = false;
      registerRenameCommands(program, runtime, {
        ...actions,
        actionRenameBatch: async (_, options) => {
          called = true;
          expect(options).toMatchObject({
            codex: false,
            codexImages: false,
            codexDocs: false,
            codexTimeoutMs: 120000,
            codexImagesTimeoutMs: 45000,
            codexDocsTimeoutMs: undefined,
            codexExecution: {
              model: reported["codex-model"].value,
              sessionRetention: reported["session-retention"].value,
            },
          });
          expect(runtime.configuration?.sections.cli.effective?.["codex-timeout"]?.value).toBe(
            options.codexTimeoutMs,
          );
          return { changedCount: 0, totalCount: 0, directoryPath: cwd };
        },
      });
      await program.parseAsync([...path, ".", "--codex-images-timeout", "45s"], { from: "user" });
      expect(called).toBe(true);
    }
  }));
