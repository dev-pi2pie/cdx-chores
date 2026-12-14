import { expect, mock, test } from "bun:test";
import { appendFile, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { requireLoopbackConfig, loopbackConfig, loopbackEnvironment } from "./fixtures/loopback";
import { withTempFixtureDir } from "../helpers/cli-test-utils";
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

test("concurrent driver checks both synthetic servers before starting either", async () => {
  await withRunnerFixture({ traceStartup: true }, async ({ options, trace }) => {
    const reject = (extra: NodeJS.ProcessEnv, message: string) => {
      const result = Bun.spawnSync({
        cmd: [
          process.execPath,
          "--no-env-file",
          join(import.meta.dir, "fixtures/concurrent-signal-owners.ts"),
        ],
        env: { ...options.env, ...extra },
        cwd: options.cwd,
        stderr: "pipe",
        timeout: 3000,
      });
      expect(result.exitCode).toBe(1);
      expect(result.stderr.toString()).toContain(message);
    };
    reject({}, "Expected a second synthetic Codex server");
    await withRunnerFixture({ traceStartup: true }, async (peer) => {
      const executable = peer.options.env!.CDX_CHORES_CODEX_PATH!;
      await appendFile(executable, "\n// changed fixture\n");
      reject(
        { FIXTURE_SECOND_HOME: peer.home, FIXTURE_SECOND_EXECUTABLE: executable },
        "Expected an isolated synthetic Codex server",
      );
      expect(await peer.trace()).toEqual([]);
    });
    expect(await trace()).toEqual([]);
  });
});

test("SDK probes require the isolated provider configuration before dispatch", async () => {
  await withTempFixtureDir("codex-loopback", async (root) => {
    const home = join(root, "home");
    const cwd = join(root, "project");
    const config = join(home, ".codex");
    await mkdir(config, { recursive: true });
    const env = loopbackEnvironment(root, "fast", 1234, "fixture-path", "fixture-id");
    expect(() => requireLoopbackConfig(cwd, env)).toThrow("ENOENT");
    const expected = loopbackConfig(config, "fast", 1234);
    const file = join(config, "config.toml");
    await writeFile(file, expected.replace("127.0.0.1", "unexpected.invalid"));
    expect(() => requireLoopbackConfig(cwd, env)).toThrow("fixture loopback provider");
    await writeFile(file, expected);
    for (const overrides of [
      { OPENAI_API_KEY: "synthetic" },
      { HTTPS_PROXY: "synthetic" },
      { XDG_CONFIG_HOME: root },
      { NO_PROXY: "" },
    ]) {
      expect(() => requireLoopbackConfig(cwd, { ...env, ...overrides })).toThrow(
        "loopback environment",
      );
    }
    expect(requireLoopbackConfig(cwd, env)).toEqual(env);
  });
});
