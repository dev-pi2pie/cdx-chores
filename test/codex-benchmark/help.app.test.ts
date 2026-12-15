import { expect, test } from "bun:test";
import { join } from "node:path";

import { startFixtureCli, withRunnerFixture } from "./fixtures/runner";

test("benchmark help works without input files and never starts Codex", async () => {
  await withRunnerFixture({}, async ({ options, trace }) => {
    const result = await startFixtureCli(
      options,
      ["codex-bench", "--config", "missing.toml", "--prompt-file", "missing.txt", "--help"],
      join(import.meta.dir, "fixtures/benchmark-spawn-guard.mjs"),
    ).completion;
    expect(result.ok, result.stderr).toBe(true);
    expect(result.stderr).toBe("");
    expect(result.stdout.trim()).not.toBe("");
    expect(await trace()).toEqual([]);
  });
}, 15000);
