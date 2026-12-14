import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { codexGuard, createCodexFixtureEnvironment } from "../helpers/codex-fixture-environment";
import { writeFile, appendFile } from "node:fs/promises";
import { join } from "node:path";
import { withTempFixtureDir } from "../helpers/cli-test-utils";

test("SDK execution and discovery forward the same invocation environment", async () => {
  await withTempFixtureDir("codex-env-parity", async (directory) => {
    const isolated = await createCodexFixtureEnvironment(directory);
    const probe = join(import.meta.dir, "fixtures/environment-parity.ts");
    for (const home of [
      undefined,
      "",
      "   ",
      "relative-home",
      join(directory, "other-home"),
      undefined,
    ]) {
      const env: NodeJS.ProcessEnv = {
        ...isolated,
        CDX_TEST_ENV_MARKER: "retained",
      };
      delete env.CODEX_HOME;
      if (home !== undefined) env.CODEX_HOME = home;
      const result = JSON.parse(
        execFileSync(process.execPath, ["--no-env-file", "--preload", codexGuard, probe], {
          cwd: directory,
          env,
          encoding: "utf8",
          timeout: 10_000,
        }),
      );
      expect(result.sdk).toEqual({ home: home ?? null, marker: "retained" });
      expect(result.discovery).toEqual(result.sdk);
      expect(result.unchanged).toBe(true);
    }
  });
});

test("isolated helpers reject a changed executable before any prompt is sent", async () => {
  await withTempFixtureDir("codex-guard", async (root) => {
    const env = await createCodexFixtureEnvironment(root);
    expect(Object.keys(env).sort()).toEqual([
      "CDX_CHORES_CODEX_PATH",
      "CODEX_HOME",
      "HOME",
      "PATH",
      "USERPROFILE",
    ]);
    const receipt = join(root, "started");
    const other = join(root, "unexpected.mjs");
    await writeFile(
      other,
      `#!/usr/bin/env node
import {writeFileSync} from "node:fs";
writeFileSync(${JSON.stringify(receipt)}, "started");
`,
      { mode: 0o755 },
    );
    const probe = join(import.meta.dir, "fixtures/environment-parity.ts");
    function reject(...args: string[]) {
      const result = spawnSync(
        process.execPath,
        ["--no-env-file", "--preload", codexGuard, probe, ...args],
        {
          cwd: root,
          env,
          encoding: "utf8",
          timeout: 3000,
        },
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("Expected the isolated synthetic Codex executable");
    }
    reject("--mismatch");
    expect(await Bun.file(receipt).exists()).toBe(false);
    await appendFile(env.CDX_CHORES_CODEX_PATH, "\n// changed fixture\n");
    reject();
  });
});
