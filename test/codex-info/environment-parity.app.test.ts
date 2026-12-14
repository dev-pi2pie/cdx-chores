import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { codexGuard, createCodexFixtureEnvironment } from "../helpers/codex-fixture-environment";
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
