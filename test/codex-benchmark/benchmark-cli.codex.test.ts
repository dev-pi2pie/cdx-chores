import { expect, test } from "bun:test";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { lifecycleDiagnostic } from "../codex-info/live-fixture";
import { REPO_ROOT } from "../helpers/cli-test-utils";
import { captureSpeedRequest, fixtureModel, speedCases } from "./fixtures/speed-provider";

type Fixture = Parameters<Parameters<typeof captureSpeedRequest>[1]>[0];

function runCli(fixture: Fixture, args: string[]) {
  const { start, env, codex } = fixture;
  return start({
    executable: process.execPath,
    args: [join(REPO_ROOT, "src/bin.ts"), ...args],
    env: { ...env, CDX_CHORES_CODEX_PATH: codex },
    timeoutMs: 18_000,
  }).completion;
}

async function rollouts(home: string, directory: string) {
  try {
    return (await readdir(join(home, directory), { recursive: true })).filter((path) =>
      path.endsWith(".jsonl"),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

// The SDK and app-server probes cover every override. Check CLI inheritance and kept sessions here.
test.each(speedCases.filter(({ selection }) => selection === undefined))(
  "benchmark CLI inherits the configured tier: $label",
  async ({ baseline, wireTier }) => {
    const requests = await captureSpeedRequest(baseline, async (fixture) => {
      const config = join(fixture.env.CODEX_HOME!, "config.toml");
      await writeFile(
        config,
        'model_reasoning_effort = "low"\n' + (await readFile(config, "utf8")),
      );
      const result = await runCli(fixture, ["codex-bench", "--runs", "1"]);
      if (!result.ok) throw new Error(`${lifecycleDiagnostic(result)}\n${result.stderr}`);
      expect(result.stdout).toContain("1/1 measured trials (1 warm-ups)");
      const configured = baseline === "fast" ? "Fast" : "Standard";
      expect(result.stdout).toContain(`Inherited (configured ${configured})`);
      expect(result.stdout).toContain("Inherited (Low)");
      expect(await rollouts(fixture.env.CODEX_HOME!, "sessions")).toHaveLength(2);
      expect(await rollouts(fixture.env.CODEX_HOME!, "archived_sessions")).toEqual([]);
    });
    expect(requests.map((request) => [request.model, request.service_tier])).toEqual([
      [fixtureModel, wireTier],
      [fixtureModel, wireTier],
    ]);
    for (const request of requests) {
      expect(JSON.stringify(request.input)).toContain("Explain how an LRU cache works");
    }
  },
  25_000,
);

test("benchmark CLI rotates two speeds with a fixed prompt and archives each trial", async () => {
  const prompt = "Compare these fixture rows: α and β.\n";
  const requests = await captureSpeedRequest("default", async (fixture) => {
    const home = fixture.env.CODEX_HOME!;
    await writeFile(join(fixture.cwd, "prompt.txt"), prompt);
    const result = await runCli(fixture, [
      "codex-bench",
      "--codex-speed",
      "fast",
      "--codex-model",
      fixtureModel,
      "--session-retention",
      "archive",
      "--codex-speed",
      "ultrafast",
      "--prompt-file",
      "prompt.txt",
    ]);
    if (!result.ok) throw new Error(`${lifecycleDiagnostic(result)}\n${result.stderr}`);
    expect(result.stdout).toContain("6/6 measured trials (2 warm-ups)");
    expect(await rollouts(home, "sessions")).toEqual([]);
    expect(new Set(await rollouts(home, "archived_sessions")).size).toBe(8);
  });
  const fast = [fixtureModel, "priority"];
  const ultrafast = [fixtureModel, "ultrafast"];
  expect(requests.map((request) => [request.model, request.service_tier])).toEqual([
    fast,
    ultrafast, // warm-ups
    fast,
    ultrafast,
    ultrafast,
    fast,
    fast,
    ultrafast,
  ]);
  for (const request of requests) {
    expect(JSON.stringify(request.input)).toContain(JSON.stringify(prompt).slice(1, -1));
  }
}, 25_000);

test("benchmark CLI sends only the explicit pairs and inherits the configured tier", async () => {
  const secondModel = `${fixtureModel}=b`;
  const requests = await captureSpeedRequest("fast", async (fixture) => {
    const catalogPath = join(fixture.env.CODEX_HOME!, "model-catalog.json");
    const catalog = JSON.parse(await readFile(catalogPath, "utf8")) as {
      models: Array<{ slug: string }>;
    };
    catalog.models.push({ ...catalog.models[0], slug: secondModel });
    await writeFile(catalogPath, JSON.stringify(catalog));
    const result = await runCli(fixture, [
      "codex-bench",
      "--case",
      `${fixtureModel}=standard`,
      "--case",
      `${secondModel}=UltraFast`,
      "--case",
      `${fixtureModel}=Inherit`,
      "--runs",
      "1",
    ]);
    if (!result.ok) throw new Error(`${lifecycleDiagnostic(result)}\n${result.stderr}`);
    expect(result.stdout).toContain("3/3 measured trials (3 warm-ups)");
    expect(result.stdout).toContain("Inherited (configured Fast)");
    expect(result.stderr).toBe("3 combinations · 3 measured trials + 3 warm-ups\n");
  });
  const pairs = [
    [fixtureModel, undefined],
    [secondModel, "ultrafast"],
    [fixtureModel, "priority"],
  ];
  expect(requests.map((request) => [request.model, request.service_tier])).toEqual([
    ...pairs,
    ...pairs,
  ]);
}, 25_000);
