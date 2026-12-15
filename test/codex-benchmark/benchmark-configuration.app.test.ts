import { expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { REPO_ROOT } from "../helpers/cli-test-utils";
import { startCliBenchmark, traceMethod, withRunnerFixture } from "./fixtures/runner";

test("the selector can surround benchmark options while --runs stays local", async () => {
  await withRunnerFixture({ traceStartup: true }, async ({ options, start, trace }) => {
    const { cwd, env } = options;
    await writeFile(
      join(cwd, "prefs.toml"),
      '[codex-bench]\nruns = 3\nsession-retention = "archive"',
    );
    const invoke = (...args: string[]) => {
      const fixture = start({
        executable: process.execPath,
        args: [join(REPO_ROOT, "src/bin.ts"), ...args],
        env: env!,
        cwd,
        timeoutMs: 5000,
        graceMs: 600,
        cleanupMs: 1500,
      });
      fixture.child.stdin.end();
      return fixture.completion;
    };
    const rejected = await invoke("--runs", "1", "codex-bench");
    expect(rejected.ok).toBe(false);
    expect(rejected.stderr).toContain("unknown option '--runs'");
    expect(await trace()).toEqual([]);

    const selector = ["--config", "prefs.toml"];
    for (const args of [
      [...selector, "codex-bench", "--runs", "1", "--json"],
      ["codex-bench", "--config=prefs.toml", "--runs", "1", "--json"],
      ["codex-bench", "--runs", "1", ...selector, "--json"],
      ["codex-bench", "--runs", "1", "--json", ...selector],
    ]) {
      const result = await invoke(...args);
      expect(result.ok, result.stderr).toBe(true);
      expect(JSON.parse(result.stdout).run).toMatchObject({
        runsPerCombination: 1,
        sessionRetention: "archive",
      });
    }
  });
}, 25_000);

test.each(["combined", "isolated"])(
  "benchmark provider and retention follow %s loading",
  async (mode) => {
    const isolated = mode === "isolated";
    await withRunnerFixture({}, async ({ options, trace }) => {
      const user = join(options.cwd, ".config");
      await mkdir(user);
      await writeFile(
        join(user, "cdx-chores.toml"),
        '[codex-bench]\ncodex-provider="personal"\nsession-retention="archive"',
      );
      await writeFile(
        join(options.cwd, "cdx-chores.json"),
        '{"codex-bench":{"session-retention":"delete"}}',
      );
      await writeFile(
        join(options.cwd, "preset.toml"),
        '[cli]\ncodex-provider="helper"\nsession-retention="archive"\n[codex-bench]\nruns=1',
      );
      const result = await startCliBenchmark({ ...options, runs: undefined }, [
        ...(isolated ? ["--no-auto-config"] : []),
        "--config=preset.toml",
        "--json",
      ]).completion;
      expect(result.ok, result.stderr).toBe(true);
      expect(JSON.parse(result.stdout).run).toMatchObject({
        requested: { provider: isolated ? null : "personal" },
        sessionRetention: isolated ? "keep" : "delete",
        warmupTrials: 1,
        completedMeasuredTrials: 1,
      });
      const events = await trace();
      expect(
        traceMethod(events, "thread/start").map((event) => event.params?.modelProvider),
      ).toEqual(isolated ? [undefined, undefined] : ["personal", "personal"]);
      expect(traceMethod(events, "thread/delete")).toHaveLength(isolated ? 0 : 2);
      expect(traceMethod(events, "thread/archive")).toHaveLength(0);
    });
  },
  15_000,
);

test.each([
  { name: "inherited axes", settings: {}, pairs: 1, runs: 3 },
  {
    name: "speed matrix",
    settings: { "codex-speed": ["standard", "Fast"], runs: 2 },
    pairs: 2,
    runs: 2,
  },
  {
    name: "duplicate cases",
    settings: { case: ["model-a=Fast", "model-b=standard", "model-a=Fast"], runs: 1 },
    pairs: 3,
    runs: 1,
  },
])("Doctor counts agree with completed trials for $name", async ({ settings, pairs, runs }) => {
  await withRunnerFixture({}, async ({ options, start, trace }) => {
    const { cwd, env } = options;
    const shared = {
      "codex-model": "helper-only",
      "codex-speed": "fast",
      "codex-reasoning-effort": "high",
      "codex-provider": "helper-provider",
      "session-retention": "archive",
    };
    await writeFile(
      join(cwd, "cdx-chores.json"),
      JSON.stringify({ cli: shared, "codex-bench": settings }),
    );
    const inspect = start({
      executable: process.execPath,
      args: [join(REPO_ROOT, "src/bin.ts"), "doctor", "config", "--json"],
      env: env!,
      cwd,
      timeoutMs: 5000,
      graceMs: 600,
      cleanupMs: 1500,
    });
    inspect.child.stdin.end();
    const result = await inspect.completion;
    expect(result.ok, result.stderr).toBe(true);
    const estimates = JSON.parse(result.stdout).configuration.sections["codex-bench"].workload;
    expect(estimates).toEqual({
      pairs,
      measured: pairs * runs,
      warmups: pairs,
      total: pairs * (runs + 1),
    });
    const run = await startCliBenchmark({ ...options, runs: undefined }, ["--json"]).completion;
    expect(run.ok, run.stderr).toBe(true);
    expect(run.stderr).toBe("");
    const report = JSON.parse(run.stdout);
    expect(report.run).toMatchObject({
      runsPerCombination: runs,
      requested: { reasoningEffort: null, provider: null },
      sessionRetention: "keep",
      warmupTrials: estimates.warmups,
      completedMeasuredTrials: estimates.measured,
    });
    expect(traceMethod(await trace(), "turn/start")).toHaveLength(estimates.total);
    if (!settings.case) expect(report.run.requested.models).toEqual([null]);
    if (!settings.case && !settings["codex-speed"])
      expect(report.run.requested.speeds).toEqual([null]);
    if (settings.case)
      expect(report.trials.map((t: { model: string }) => t.model)).toEqual([
        "model-a",
        "model-b",
        "model-a",
        "model-a",
        "model-b",
        "model-a",
      ]);
    if (runs === 2) {
      const override = await startCliBenchmark(options, ["--json"]).completion;
      expect(override.ok, override.stderr).toBe(true);
      expect(JSON.parse(override.stdout).run).toMatchObject({
        warmupTrials: 2,
        completedMeasuredTrials: 2,
        runsPerCombination: 1,
      });
    }
  });
});

test("an explicit axis or case replaces the comparison and preserves independent settings", async () => {
  await withRunnerFixture({}, async ({ options }) => {
    await writeFile(
      join(options.cwd, "cdx-chores.toml"),
      `[cli]
color-theme="light"
codex-speed="invalid"
[codex-bench]
codex-model=["model-b"]
codex-speed=["standard","ultrafast"]
codex-provider="fixture-provider"
codex-reasoning-effort="high"
session-retention="archive"
compact=true
show-token-usage=true
runs=1`,
    );
    const run = (...args: string[]) =>
      startCliBenchmark({ ...options, runs: undefined }, args).completion;
    // The simulated catalog advertises Ultrafast for model-a only.
    const configured = await run();
    expect(configured.ok, configured.stderr).toBe(true);
    expect(configured.stdout).toContain("Tokens ·");
    expect(configured.stdout).not.toContain("Codex benchmark completed");
    expect(configured.stderr).toContain("unavailable (model-b/ultrafast)");
    const model = await run("--codex-model", "model-a", "--json");
    expect(model.ok, model.stderr).toBe(true);
    expect(model.stderr).toBe("");
    const report = JSON.parse(model.stdout);
    expect(report.run).toMatchObject({
      requested: {
        models: ["model-a"],
        speeds: [null],
        reasoningEffort: "high",
        provider: "fixture-provider",
      },
      sessionRetention: "archive",
      warmupTrials: 1,
    });
    expect(report.tokenUsage).toBeDefined();
    expect(report.trials[0].sessionRetention.status).toBe("archived");
    const human = await run("--case", "model-a=fast", "--no-compact", "--no-show-token-usage");
    expect(human.ok, human.stderr).toBe(true);
    expect(human.stdout).toContain("Codex benchmark completed 1/1");
    expect(human.stdout).not.toContain("Reported token usage");
    expect(human.stderr).toBe(
      "1 combination · 1 measured trial + 1 warm-up\nCodex session retention: archive (project)\n",
    );

    await writeFile(
      join(options.cwd, "cdx-chores.toml"),
      `[codex-bench]
case=["model-b=standard","model-a=fast"]
show-token-usage=true
runs=1`,
    );
    const speed = await run("--codex-speed", "ultrafast", "--no-show-token-usage", "--json");
    expect(speed.ok, speed.stderr).toBe(true);
    const inherited = JSON.parse(speed.stdout);
    expect(inherited.run.requested).toMatchObject({ models: [null], speeds: ["ultrafast"] });
    expect(inherited.trials).toEqual([
      expect.objectContaining({ model: null, requestedSpeed: "ultrafast" }),
      expect.objectContaining({ model: null, requestedSpeed: "ultrafast" }),
    ]);
    expect(inherited.tokenUsage).toBeUndefined();
  });
}, 15000);
