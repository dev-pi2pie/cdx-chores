import { expect, mock, test } from "bun:test";
import { unlink } from "node:fs/promises";
import { join } from "node:path";

import { startCliBenchmark, withRunnerFixture } from "./fixtures/runner";

test("Bun and Node reject unsafe benchmark fixtures before launching a child", async () => {
  await withRunnerFixture({}, async ({ options }) => {
    const start = mock((): never => {
      throw new Error("Unexpected benchmark launch.");
    });
    const node = { nodeCaller: join(options.cwd, "caller.mjs"), nodeOptions: [] };
    const reject = (env?: NodeJS.ProcessEnv, reason = "isolated synthetic benchmark fixture") => {
      for (const launch of [undefined, node]) {
        expect(() => startCliBenchmark({ ...options, env }, [], launch, start)).toThrow(reason);
      }
    };

    reject();
    reject(Object.create(options.env!));
    for (const key of ["HOME", "CODEX_HOME", "CDX_CHORES_CODEX_PATH"]) {
      const env = { ...options.env };
      delete env[key];
      reject(env);
      reject({ ...env, [key]: join(options.cwd, "unexpected") });
    }
    reject({ ...options.env, CODEX_API_KEY: "synthetic-caller-secret" });
    reject({ ...options.env, NODE_OPTIONS: "--require=unexpected-loader" });
    reject({ ...options.env, USERPROFILE: join(options.cwd, "unexpected") });
    await unlink(options.env!.CDX_CHORES_CODEX_PATH!);
    reject(options.env, "ENOENT");
    expect(start).not.toHaveBeenCalled();
  });
});
