import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Command } from "commander";
import { runCli } from "../../../src/command";
import * as actions from "../../../src/cli/actions";
import { registerRenameCommands } from "../../../src/cli/commands/rename";
import { prepareConfiguration } from "../../../src/cli/program/configuration";
import { createCapturedRuntime, REPO_ROOT, withTempFixtureDir } from "../../helpers/cli-test-utils";
import { withSdkRecorder } from "../../codex-adapters/direct/fixtures/sdk-recorder";

test("helper commands deliver their own settings and explicit overrides to the SDK", async () => {
  await withSdkRecorder(
    async ({ cwd, env, readArgs }) => {
      await writeFile(
        join(cwd, "cdx-chores.toml"),
        `[interactive]
codex-model = "Menu"
codex-speed = "standard"
[data.query.codex]
codex-model = "Direct"
codex-reasoning-effort = "HIGH"
codex-provider = "Company"
`,
      );
      await writeFile(join(cwd, "rows.csv"), "value\n1\n");
      const cli = join(REPO_ROOT, "src/bin.ts");
      const menu = join(import.meta.dir, "fixtures/interactive-query.ts");
      function run(file: string, ...args: string[]) {
        return execFileSync(process.execPath, [file, ...args], {
          cwd,
          env: env(),
          encoding: "utf8",
          stdio: "pipe",
          timeout: 10_000,
        });
      }
      const report = JSON.parse(run(cli, "doctor", "config", "--json")).configuration.sections;
      const direct = report["data.query.codex"].effective;
      const query = ["data", "query", "codex", "rows.csv", "--intent", "Count rows", "--print-sql"];
      run(cli, ...query);
      run(cli, ...query, "--codex-model", "CLI");
      run(menu);
      run(menu, "interactive", "--codex-model", "Override");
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
        expect(args).toContain('model_reasoning_effort="low"');
        expect(args.join(" ")).not.toContain("model_provider");
      }
    },
    JSON.stringify({
      sql: "select count(*) as total from file",
      reasoning_summary: "Counts rows.",
    }),
  );
}, 25_000);

test("rename batch and its alias preserve consent and scoped timeouts", () =>
  withTempFixtureDir("helper-alias", async (cwd) => {
    await writeFile(
      join(cwd, "test.toml"),
      '[rename.batch]\ncodex-timeout="2m"\nsession-retention="archive"\ncodex-model="Photo"',
    );
    const doctor = createCapturedRuntime({ cwd });
    await runCli(
      ["node", "cdx-chores", "--config", "test.toml", "doctor", "config", "--json"],
      doctor.runtime,
    );
    const reported = JSON.parse(doctor.stdout.text).configuration.sections["rename.batch"]
      .effective;
    expect(reported["codex-timeout"].value).toBe("2m");
    for (const path of [["rename", "batch"], ["batch-rename"]]) {
      const program = new Command().exitOverride();
      const { runtime } = createCapturedRuntime({ cwd });
      program.hook("preAction", (_, command) =>
        prepareConfiguration(runtime, command, { mode: "explicit", path: "test.toml" }),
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
          expect(
            runtime.configuration?.sections["rename.batch"].effective?.["codex-timeout"]?.value,
          ).toBe(options.codexTimeoutMs);
          return { changedCount: 0, totalCount: 0, directoryPath: cwd };
        },
      });
      await program.parseAsync([...path, ".", "--codex-images-timeout", "45s"], { from: "user" });
      expect(called).toBe(true);
    }
  }));
