import { readFileSync } from "node:fs";
import { join } from "node:path";

export const fixtureModel = "fixture-speed-model";

export function loopbackConfig(home: string, baseline: "default" | "fast", port: number) {
  const origin = `http://127.0.0.1:${port}/`;
  return [
    `model = "${fixtureModel}"`,
    `model_catalog_json = ${JSON.stringify(join(home, "model-catalog.json"))}`,
    'model_provider = "fixture"',
    `service_tier = "${baseline}"`,
    'web_search = "disabled"',
    "[model_providers.fixture]",
    'name = "Loopback fixture"',
    `base_url = "${origin}v1"`,
    'wire_api = "responses"',
    "requires_openai_auth = false",
    "supports_websockets = false",
    "request_max_retries = 0",
    "stream_max_retries = 0",
    "[features]",
    "plugins = false",
    "fast_mode = true",
    "ultrafast_mode = true",
  ].join("\n");
}

// Also check inside the two SDK drivers, which can be executed without Bun's test launcher.
export function requireLoopbackProvider(cwd: string, env: NodeJS.ProcessEnv) {
  const root = join(cwd, "..");
  const home = join(root, "home", ".codex");
  const port = Number(env.FIXTURE_PROVIDER_PORT);
  const baseline = env.FIXTURE_SERVICE_TIER;
  if (
    !env.FIXTURE_REPO_ROOT ||
    env.CDX_CHORES_CODEX_PATH !== join(env.FIXTURE_REPO_ROOT, "node_modules", ".bin", "codex") ||
    env.HOME !== join(root, "home") ||
    env.USERPROFILE !== env.HOME ||
    env.CODEX_HOME !== home ||
    env.CODEX_API_KEY ||
    env.OPENAI_API_KEY ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    (baseline !== "default" && baseline !== "fast")
  )
    throw new Error("Expected an isolated Codex loopback environment.");
  const actual = readFileSync(join(home, "config.toml"), "utf8");
  const expected = loopbackConfig(home, baseline, port);
  if (actual !== expected && actual !== 'model_reasoning_effort = "low"\n' + expected) {
    throw new Error("Expected the fixture loopback provider.");
  }
  return home;
}
