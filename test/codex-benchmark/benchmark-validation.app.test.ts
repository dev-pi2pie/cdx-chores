import { expect, test } from "bun:test";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { startFixtureProcess } from "../../scripts/testing/fixtures/fixture-process";
import { REPO_ROOT, withTempFixtureDir } from "../helpers/cli-test-utils";

test("benchmark CLI rejects invalid runs, speed, retention and prompt files before Codex starts", async () => {
  let stopped = true;
  await withTempFixtureDir(
    "benchmark-validation",
    async (cwd) => {
      const home = join(cwd, "codex-home");
      const executable = join(cwd, "unexpected-codex.cjs");
      await mkdir(home);
      await writeFile(
        executable,
        '#!/usr/bin/env node\nrequire("node:fs").writeFileSync(require("node:path").join(process.env.CODEX_HOME, "started"), "");\n',
        { mode: 0o755 },
      );
      await writeFile(join(cwd, "empty.txt"), " \n");
      await writeFile(join(cwd, "invalid.txt"), Buffer.from([0xff]));
      for (const { args, message } of [
        { args: ["--runs", "0"], message: "positive integer" },
        { args: ["--runs", "2.5"], message: "positive integer" },
        { args: ["--runs", "1", "--runs", "2"], message: "may only be specified once" },
        { args: ["--codex-speed", "normal"], message: "Codex speed must be one of" },
        { args: ["--case", "model"], message: "Use MODEL=SPEED with a nonempty model" },
        { args: ["--case", " =fast"], message: "Use MODEL=SPEED with a nonempty model" },
        {
          args: ["--case", "model="],
          message: "SPEED must be standard, fast, ultrafast, or inherit",
        },
        {
          args: ["--case", "model=normal"],
          message: "SPEED must be standard, fast, ultrafast, or inherit",
        },
        {
          args: ["--case", "model=fast", "--codex-model", "model"],
          message: "cannot be used with",
        },
        { args: ["--codex-speed", "fast", "--case", "model=fast"], message: "cannot be used with" },
        { args: ["--session-retention", "remove"], message: "Session retention must be one of" },
        { args: ["--prompt-file", "missing.txt"], message: "Unable to load --prompt-file" },
        { args: ["--prompt-file", "empty.txt"], message: "Prompt file is empty" },
        { args: ["--prompt-file", "invalid.txt"], message: "utf-8" },
      ]) {
        const child = startFixtureProcess({
          executable: process.execPath,
          args: [join(REPO_ROOT, "src/bin.ts"), "codex-bench", ...args],
          cwd,
          env: {
            PATH: process.env.PATH,
            HOME: cwd,
            CODEX_HOME: home,
            CDX_CHORES_CODEX_PATH: executable,
          },
          timeoutMs: 5000,
          graceMs: 600,
          cleanupMs: 1500,
        });
        stopped = false;
        const result = await child.completion;
        stopped = result.stopped;
        expect(result.reason).toBe("exit-failed");
        expect(result.issues).toEqual([]);
        expect(result.exitCode).toBeGreaterThan(0);
        expect(result.stderr.toLowerCase()).toContain(message.toLowerCase());
        expect(result.stdout).toBe("");
        expect(await readdir(home)).toEqual([]);
      }
    },
    () => stopped,
  );
}, 25_000);
