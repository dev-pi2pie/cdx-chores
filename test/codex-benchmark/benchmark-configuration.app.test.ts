import { expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  startCliBenchmark,
  startFixtureCli,
  traceMethod,
  withRunnerFixture,
} from "./fixtures/runner";

test("a helper error preserves display preferences and independent benchmark execution", async () => {
  await withRunnerFixture({}, async ({ options, trace }) => {
    const { cwd } = options;
    const preload = join(cwd, "stdout-tty.mjs");
    await writeFile(preload, 'Object.defineProperty(process.stdout, "isTTY", { value: true });');
    const prompt = join(cwd, "sample.txt");
    await writeFile(prompt, "Fixture prompt");
    const config = join(cwd, "prefs.toml");
    const args = ["--prompt-file", "sample.txt", "--config", "prefs.toml"];
    await writeFile(
      config,
      '[cli]\ncodex-speed="inherit"\ncolor-theme="dark"\nno-color=true\npath-style="absolute"\n[codex-bench]\ncase=["model-a=inherit"]',
    );
    const saved = await startCliBenchmark(options, args, preload).completion;
    expect(saved.ok, saved.stderr).toBe(true);
    expect(saved.stdout).toContain("Prompt source · " + prompt);
    expect(saved.stdout).not.toContain("\x1b");
    const starts = traceMethod(await trace(), "thread/start");
    expect(starts.map((event) => event.params?.model)).toEqual(["model-a", "model-a"]);
    expect(
      traceMethod(await trace(), "turn/start").map((event) => event.params?.serviceTierForTurn),
    ).toEqual([undefined, undefined]);
    await writeFile(config, '[cli]\ncolor-theme="dark"\nno-color=false\npath-style="relative"');
    const normal = await startCliBenchmark(options, args, preload).completion;
    expect(normal.ok, normal.stderr).toBe(true);
    expect(normal.stdout).toContain("\x1b[1m");
    expect(normal.stdout).toContain("Prompt source · sample.txt");
    const override = await startCliBenchmark(options, ["--abs", ...args, "--no-color"], preload)
      .completion;
    expect(override.ok, override.stderr).toBe(true);
    expect(override.stdout).not.toContain("\x1b");
    expect(override.stdout).toContain("Prompt source · " + prompt);
  });
}, 45_000);

test("the selector can surround benchmark options while --runs stays local", async () => {
  await withRunnerFixture({ traceStartup: true }, async ({ options, trace }) => {
    const { cwd } = options;
    await writeFile(
      join(cwd, "prefs.toml"),
      '[codex-bench]\nruns = 3\nsession-retention = "archive"',
    );
    const invoke = (...args: string[]) => {
      const fixture = startFixtureCli(options, args);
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
}, 75_000);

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
        requested: { provider: "helper" },
        sessionRetention: "archive",
        warmupTrials: 1,
        completedMeasuredTrials: 1,
      });
      const events = await trace();
      expect(
        traceMethod(events, "thread/start").map((event) => event.params?.modelProvider),
      ).toEqual(["helper", "helper"]);
      expect(traceMethod(events, "thread/delete")).toHaveLength(0);
      expect(traceMethod(events, "thread/archive").map(({ params }) => params?.threadId)).toEqual([
        "thread-1",
        "thread-2",
      ]);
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
])(
  "Doctor counts agree with completed trials for $name",
  async ({ settings, pairs, runs }) => {
    await withRunnerFixture({}, async ({ options, trace }) => {
      const { cwd } = options;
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
      const inspect = startFixtureCli(options, ["doctor", "config", "--json"]);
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
        requested: { reasoningEffort: "high", provider: "helper-provider" },
        sessionRetention: "archive",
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
  },
  45_000,
);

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
}, 60_000);
