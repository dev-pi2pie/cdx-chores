import { expect, mock, test } from "bun:test";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { requireLoopbackProvider, loopbackConfig } from "./fixtures/loopback";
import { REPO_ROOT, withTempFixtureDir } from "../helpers/cli-test-utils";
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
    for (const key of ["HOME", "USERPROFILE", "CODEX_HOME", "CDX_CHORES_CODEX_PATH"]) {
      const env = { ...options.env };
      delete env[key];
      reject(env);
      reject({ ...env, [key]: join(options.cwd, "unexpected") });
    }
    reject({ ...options.env, CODEX_API_KEY: "synthetic-caller-secret" });
    reject({ ...options.env, NODE_OPTIONS: "--require=unexpected-loader" });
    await unlink(options.env!.CDX_CHORES_CODEX_PATH!);
    reject(options.env, "ENOENT");
    expect(start).not.toHaveBeenCalled();
  });
});

test("concurrent driver rejects a missing second server before starting the first", async () => {
  await withRunnerFixture({ traceStartup: true }, async ({ options, trace }) => {
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        "--no-env-file",
        join(import.meta.dir, "fixtures/concurrent-signal-owners.ts"),
      ],
      env: options.env!,
      cwd: options.cwd,
      stderr: "pipe",
      timeout: 3000,
    });
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain("Expected a second synthetic Codex server");
    expect(await trace()).toEqual([]);
  });
});

test("SDK probes require the isolated provider configuration before dispatch", async () => {
  await withTempFixtureDir("codex-loopback", async (root) => {
    const home = join(root, "home");
    const cwd = join(root, "project");
    const config = join(home, ".codex");
    await mkdir(config, { recursive: true });
    const env = {
      HOME: home,
      USERPROFILE: home,
      CODEX_HOME: config,
      FIXTURE_REPO_ROOT: REPO_ROOT,
      CDX_CHORES_CODEX_PATH: join(REPO_ROOT, "node_modules", ".bin", "codex"),
      FIXTURE_PROVIDER_PORT: "1234",
      FIXTURE_SERVICE_TIER: "fast",
    };
    expect(() => requireLoopbackProvider(cwd, env)).toThrow("ENOENT");
    const expected = loopbackConfig(config, "fast", 1234);
    const file = join(config, "config.toml");
    await writeFile(file, expected.replace("127.0.0.1", "unexpected.invalid"));
    expect(() => requireLoopbackProvider(cwd, env)).toThrow("fixture loopback provider");
    await writeFile(file, expected);
    expect(() => requireLoopbackProvider(cwd, { ...env, OPENAI_API_KEY: "synthetic" })).toThrow(
      "loopback environment",
    );
    expect(requireLoopbackProvider(cwd, env)).toBe(config);
  });
});
