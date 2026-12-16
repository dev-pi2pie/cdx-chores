import { expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadConfiguration } from "../../src/cli/configuration/loader";
import { resolveConfiguration } from "../../src/cli/configuration/resolution";
import { withTempFixtureDir } from "../helpers/cli-test-utils";
import {
  benchmarkSpawnGuard as guard,
  startFixtureCli,
  traceMethod,
  withRunnerFixture,
} from "./fixtures/runner";

test("all five file roles accept the same six scalars and three comparison keys", () =>
  withTempFixtureDir("benchmark-roles", async (cwd) => {
    const user = join(cwd, "profile");
    await mkdir(user);
    const env = { XDG_CONFIG_HOME: user };
    const scalars = {
      "codex-provider": "fixture-provider",
      "codex-reasoning-effort": "low",
      "session-retention": "archive",
      runs: 2,
      compact: true,
      "show-token-usage": true,
    };
    const project = join(cwd, "cdx-chores.json");
    const personal = join(user, "cdx-chores.json");
    for (const [role, path, source] of [
      ["user", personal, "user"],
      ["project", project, "project"],
      ["explicit-user", personal, "explicit"],
      ["explicit-project", project, "explicit"],
      ["preset", join(cwd, "prefs.json"), "explicit"],
    ] as const) {
      for (const comparison of [
        { case: ["model-a=fast"] },
        { "codex-model": ["model-a"], "codex-speed": ["fast", "standard"] },
      ]) {
        await writeFile(path, JSON.stringify({ "codex-bench": { ...scalars, ...comparison } }));
        const selection =
          source === "explicit"
            ? ({ mode: "combined", path } as const)
            : ({ mode: "automatic" } as const);
        const load = await loadConfiguration({ cwd, env, ...selection });
        expect(load.discovery.sources.find((s) => s.source === source)?.role).toBe(role);
        const result = resolveConfiguration(load).sections["codex-bench"];
        expect(result.status).toBe("valid");
        for (const [key, value] of Object.entries(scalars)) {
          expect(result.effective).toMatchObject({
            [key]: { source, value, sourceSection: "codex-bench" },
          });
        }
        if (comparison.case) {
          expect(result.effective?.case).toMatchObject({
            source,
            value: [{ model: "model-a", requestedSpeed: "fast" }],
          });
          expect(result.effective).not.toHaveProperty("codex-speed");
        } else {
          expect(result.effective).toMatchObject({
            "codex-model": { source, value: ["model-a"] },
            "codex-speed": { source, value: ["fast", "standard"] },
          });
          expect(result.effective).not.toHaveProperty("case");
        }
      }
    }
  }));

const cases = '[codex-bench]\ncase=["A=fast","B=standard"]\nruns=3\nsession-retention="archive"';
const first = ["--case", "C=fast", "--runs", "1"];
const last = "--case=D=standard";
const selector = ["--config", "benchmark.toml"];
const reserved = "--config=cdx-chores.toml";

test("a dropped benchmark override is rejected before starting a different executable", async () => {
  await withRunnerFixture({}, async ({ options, start, trace }) => {
    if (!options.env) throw Error("Missing synthetic environment");
    // Use Bun itself as the harmless substitute for a misdirected app-server launch.
    const probe = start({
      executable: process.execPath,
      args: [
        "--no-env-file",
        "--preload",
        guard,
        "-e",
        'import { spawn } from "node:child_process"; spawn(process.execPath, ["app-server"], { env: process.env });',
      ],
      cwd: options.cwd,
      env: options.env,
      timeoutMs: 5000,
      graceMs: 600,
      cleanupMs: 1500,
    });
    const result = await probe.completion;
    expect(result.ok).toBe(false);
    expect(result.stderr).toContain("Refusing to launch outside the synthetic benchmark fixture");
    expect(await trace()).toEqual([{ method: "guard/spawn" }]);
  });
}, 10000);

test.each([
  { name: "leading selector", args: [...selector, "codex-bench", ...first, last], order: "ABCD" },
  { name: "middle selector", args: ["codex-bench", ...first, ...selector, last], order: "CABD" },
  {
    name: "trailing selector",
    args: ["codex-bench", ...first, last, "--config=benchmark.toml"],
    order: "CDAB",
  },
  { name: "reserved Project", args: ["codex-bench", ...first, reserved, last], order: "CD" },
  {
    name: "isolated reserved path",
    args: ["codex-bench", ...first, reserved, last, "--no-auto-config"],
    order: "CABD",
  },
])(
  "the $name schedules $order in both rounds",
  async ({ args, order }) => {
    await withRunnerFixture(
      { catalogModels: ["A", "B", "C", "D"], traceStartup: true },
      async ({ options, trace }) => {
        const filename = args.includes(reserved) ? "cdx-chores.toml" : "benchmark.toml";
        await writeFile(join(options.cwd, filename), cases);
        if (order === "CABD") {
          const isolated = args.includes("--no-auto-config");
          const inspect = await startFixtureCli(
            options,
            [
              "doctor",
              "config",
              ...(isolated ? ["--no-auto-config"] : []),
              "--config",
              filename,
              "--json",
            ],
            guard,
          ).completion;
          expect(inspect.ok, inspect.stderr).toBe(true);
          const configuration = JSON.parse(inspect.stdout).configuration;
          expect(configuration.mode).toBe(isolated ? "explicit" : "combined");
          expect(configuration.sections["codex-bench"].workload).toEqual({
            pairs: 2,
            warmups: 2,
            measured: 6,
            total: 8,
          });
          expect(await trace()).toEqual([]);
        }
        const run = await startFixtureCli(options, [...args, "--json"], guard).completion;
        expect(run.ok, run.stderr).toBe(true);
        const report = JSON.parse(run.stdout);
        const pairs = Array.from(order, (model) => ({
          model,
          requestedSpeed: "AC".includes(model) ? "fast" : "standard",
        }));
        expect(report.run).toMatchObject({
          requested: { cases: pairs },
          runsPerCombination: 1,
          sessionRetention: "archive",
          warmupTrials: pairs.length,
          measuredTrials: pairs.length,
          completedMeasuredTrials: pairs.length,
        });
        const rounds = [...pairs, ...pairs];
        expect(report.trials).toMatchObject(
          rounds.map((pair, i) => ({
            ...pair,
            warmup: i < pairs.length,
            round: i < pairs.length ? 0 : 1,
            status: "completed",
            sessionRetention: { status: "archived" },
          })),
        );
        const events = await trace();
        expect(traceMethod(events, "guard/spawn")).toHaveLength(1);
        expect(traceMethod(events, "thread/start").map((event) => event.params?.model)).toEqual(
          rounds.map((pair) => pair.model),
        );
        expect(
          traceMethod(events, "turn/start").map((event) => event.params?.serviceTierForTurn),
        ).toEqual(rounds.map((pair) => (pair.requestedSpeed === "fast" ? "priority" : "default")));
        expect(
          traceMethod(events, "thread/archive").map((event) => event.params?.threadId),
        ).toEqual(report.trials.map((trial: { threadId: string }) => trial.threadId));
      },
    );
  },
  30000,
);

test("a speed-only Preset drops both Project axes but keeps the run count", async () => {
  await withRunnerFixture({}, async ({ options, trace }) => {
    await writeFile(
      join(options.cwd, "cdx-chores.toml"),
      '[codex-bench]\ncodex-model=["model-b"]\ncodex-speed=["standard"]\nruns=5',
    );
    await writeFile(join(options.cwd, "speeds.json"), '{"codex-bench":{"codex-speed":["fast"]}}');
    const run = await startFixtureCli(
      options,
      ["codex-bench", "--config=speeds.json", "--json"],
      guard,
    ).completion;
    expect(run.ok, run.stderr).toBe(true);
    expect(JSON.parse(run.stdout).run).toMatchObject({
      requested: { models: [null], speeds: ["fast"] },
      runsPerCombination: 5,
      warmupTrials: 1,
      completedMeasuredTrials: 5,
    });
    const events = await trace();
    expect(traceMethod(events, "thread/start").map((e) => e.params?.model)).toEqual(
      Array(6).fill(undefined),
    );
    expect(traceMethod(events, "turn/start").map((e) => e.params?.serviceTierForTurn)).toEqual(
      Array(6).fill("priority"),
    );
  });
}, 15000);

test("split matrix axes preserve duplicates and form the full product", async () => {
  await withRunnerFixture({}, async ({ options, trace }) => {
    await writeFile(
      join(options.cwd, "matrix.jsonc"),
      JSON.stringify({
        "codex-bench": {
          "codex-model": ["model-b"],
          "codex-speed": ["fast"],
          runs: 1,
        },
      }),
    );
    const run = await startFixtureCli(
      options,
      [
        "codex-bench",
        "--codex-speed=standard",
        "--codex-model",
        "model-a",
        "--config",
        "matrix.jsonc",
        "--codex-model=model-a",
        "--codex-speed",
        "standard",
        "--json",
      ],
      guard,
    ).completion;
    expect(run.ok, run.stderr).toBe(true);
    const report = JSON.parse(run.stdout);
    const models = ["model-a", "model-b", "model-a"];
    const speeds = ["standard", "fast", "standard"];
    const pairs = models.flatMap((model) =>
      speeds.map((requestedSpeed) => ({ model, requestedSpeed })),
    );
    expect(report.run).toMatchObject({
      requested: { models, speeds },
      warmupTrials: 9,
      completedMeasuredTrials: 9,
    });
    expect(report.trials).toMatchObject([...pairs, ...pairs]);
    expect(traceMethod(await trace(), "turn/start")).toHaveLength(18);
  });
}, 15000);

test.each(["before", "after"])(
  "scalar and boolean flags win %s the Preset",
  async (position) => {
    await withRunnerFixture({}, async ({ options, trace }) => {
      await writeFile(
        join(options.cwd, "prefs.toml"),
        '[codex-bench]\nruns=3\ncompact=true\nshow-token-usage=false\ncodex-provider="file"\ncodex-reasoning-effort="high"\nsession-retention="archive"',
      );
      const flags = [
        "--no-compact",
        "--show-token-usage",
        "--runs",
        "1",
        "--codex-provider",
        "fixture",
        "--codex-reasoning-effort",
        "low",
        "--session-retention",
        "delete",
      ];
      const named = "--config=prefs.toml";
      const args = position === "before" ? [...flags, named] : [named, ...flags];
      const run = await startFixtureCli(options, ["codex-bench", ...args], guard).completion;
      expect(run.ok, run.stderr).toBe(true);
      expect(run.stdout).toContain("Codex benchmark completed 1/1");
      expect(run.stdout).toContain("Reported token usage");
      const events = await trace();
      expect(traceMethod(events, "thread/start").map((e) => e.params?.modelProvider)).toEqual([
        "fixture",
        "fixture",
      ]);
      expect(traceMethod(events, "turn/start").map((e) => e.params?.effort)).toEqual([
        "low",
        "low",
      ]);
      expect(traceMethod(events, "thread/delete")).toHaveLength(2);
      expect(traceMethod(events, "thread/archive")).toHaveLength(0);
      await writeFile(
        join(options.cwd, "prefs.toml"),
        "[codex-bench]\nruns=1\ncompact=false\nshow-token-usage=true",
      );
      const reverse = ["--compact", "--no-show-token-usage"];
      const inverted = position === "before" ? [...reverse, named] : [named, ...reverse];
      const compact = await startFixtureCli(options, ["codex-bench", ...inverted], guard)
        .completion;
      expect(compact.ok, compact.stderr).toBe(true);
      expect(compact.stdout).not.toContain("Codex benchmark completed");
      expect(compact.stdout).not.toContain("Tokens ·");
    });
  },
  30000,
);

test("an unavailable Preset tier stays in the comparison without a fallback turn", async () => {
  await withRunnerFixture({}, async ({ options, trace }) => {
    await writeFile(
      join(options.cwd, "tier.toml"),
      '[codex-bench]\ncase=["model-b=ultrafast"]\nruns=1',
    );
    const run = await startFixtureCli(
      options,
      ["codex-bench", "--case=model-a=fast", "--config=tier.toml", "--json"],
      guard,
    ).completion;
    expect(run.ok, run.stderr).toBe(true);
    const unavailable = {
      model: "model-b",
      requestedSpeed: "ultrafast",
      status: "unavailable",
      inferenceAttempted: false,
    };
    const completed = { model: "model-a", status: "completed" };
    expect(JSON.parse(run.stdout).trials).toMatchObject([
      completed,
      unavailable,
      completed,
      unavailable,
    ]);
    expect(traceMethod(await trace(), "turn/start")).toHaveLength(2);
  });
}, 15000);

test("Doctor counts configured tiers before the benchmark checks availability", async () => {
  await withRunnerFixture({ traceStartup: true }, async ({ options, trace }) => {
    await writeFile(
      join(options.cwd, "tiers.toml"),
      '[codex-bench]\ncase=["model-a=fast","model-b=ultrafast"]\nruns=1',
    );
    const preset = "--config=tiers.toml";
    const text = await startFixtureCli(options, ["doctor", "config", preset], guard).completion;
    expect(text.ok, text.stderr).toBe(true);
    expect(text.stdout).toContain("model-a=fast, model-b=ultrafast (preset [codex-bench])");
    expect(text.stdout).toContain("pairs 2 · warm-ups 2 · measured 2 · total 4");
    expect(await trace()).toEqual([]);

    const json = await startFixtureCli(options, ["doctor", preset, "config", "--json"], guard)
      .completion;
    expect(json.ok, json.stderr).toBe(true);
    expect(JSON.parse(json.stdout).configuration.sections["codex-bench"]).toMatchObject({
      status: "valid",
      workload: { pairs: 2, warmups: 2, measured: 2, total: 4 },
    });
    expect(await trace()).toEqual([]);

    const run = await startFixtureCli(options, ["codex-bench", preset, "--json"], guard).completion;
    expect(run.ok, run.stderr).toBe(true);
    const fast = { model: "model-a", requestedSpeed: "fast", status: "completed" };
    const unavailable = {
      model: "model-b",
      requestedSpeed: "ultrafast",
      status: "unavailable",
      inferenceAttempted: false,
    };
    expect(JSON.parse(run.stdout).trials).toMatchObject([fast, unavailable, fast, unavailable]);
    const events = await trace();
    expect(traceMethod(events, "guard/spawn")).toHaveLength(1);
    expect(traceMethod(events, "fixture/start")).toHaveLength(1);
    expect(traceMethod(events, "thread/start").map((e) => e.params?.model)).toEqual([
      "model-a",
      "model-a",
    ]);
    expect(traceMethod(events, "turn/start").map((e) => e.params?.serviceTierForTurn)).toEqual([
      "priority",
      "priority",
    ]);
  });
}, 45000);
