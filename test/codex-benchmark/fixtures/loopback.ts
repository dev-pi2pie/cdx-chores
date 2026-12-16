import { liveEnvironment } from "../../codex-info/fixtures/live-environment.ts";
import { installedCodex } from "./paths.ts";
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

export function loopbackEnvironment(
  root: string,
  baseline: "default" | "fast",
  port: number,
  path: string | undefined,
  providerId: string,
) {
  return {
    ...liveEnvironment(root, path),
    CODEX_HOME: join(root, "home", ".codex"),
    CDX_CHORES_CODEX_PATH: installedCodex,
    NO_PROXY: "127.0.0.1",
    FIXTURE_PROVIDER_ID: providerId,
    FIXTURE_PROVIDER_PORT: String(port),
    FIXTURE_SERVICE_TIER: baseline,
  };
}

// Also check inside the two SDK drivers, which can be executed without Bun's test launcher.
export function requireLoopbackConfig(cwd: string, env: NodeJS.ProcessEnv) {
  const root = join(cwd, "..");
  const home = join(root, "home", ".codex");
  const port = Number(env.FIXTURE_PROVIDER_PORT);
  const baseline = env.FIXTURE_SERVICE_TIER;
  if (
    !env.PATH ||
    !env.FIXTURE_PROVIDER_ID ||
    cwd !== join(root, "project") ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    (baseline !== "default" && baseline !== "fast")
  )
    throw new Error("Expected an isolated Codex loopback environment.");
  const allowed = loopbackEnvironment(root, baseline, port, env.PATH, env.FIXTURE_PROVIDER_ID);
  if (
    // macOS initializes this process-local setting even for an empty environment.
    Object.keys(env).some(
      (key) =>
        !(process.platform === "darwin" && key === "__CF_USER_TEXT_ENCODING") &&
        !Object.hasOwn(allowed, key),
    ) ||
    Object.entries(allowed).some(([key, value]) => env[key] !== value)
  ) {
    throw new Error("Expected an isolated Codex loopback environment.");
  }
  const actual = readFileSync(join(home, "config.toml"), "utf8");
  const expected = loopbackConfig(home, baseline, port);
  if (actual !== expected && actual !== 'model_reasoning_effort = "low"\n' + expected) {
    throw new Error("Expected the fixture loopback provider.");
  }
  return allowed;
}

// A stale configuration can point to a closed port or an unrelated local listener.
// Never send a prompt or follow a redirect to check the current provider's identity.
export async function requireReadyProvider(cwd: string, env: NodeJS.ProcessEnv) {
  const allowed = requireLoopbackConfig(cwd, env);
  const response = await fetch(`http://127.0.0.1:${allowed.FIXTURE_PROVIDER_PORT}/fixture-ready`, {
    method: "HEAD",
    redirect: "error",
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok || response.headers.get("x-fixture-id") !== allowed.FIXTURE_PROVIDER_ID)
    throw new Error("Unexpected Codex fixture provider.");
  return allowed;
}
