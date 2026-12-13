import { access, constants, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { lifecycleDiagnostic, withLiveCodexFixture } from "../../codex-info/live-fixture";
import { REPO_ROOT } from "../../helpers/cli-test-utils";

const codex = join(REPO_ROOT, "node_modules", ".bin", "codex");
export const fixtureModel = "fixture-speed-model";
export const fixturePrompt = "Reply with fixture-ok.";
export const fixtureAnswer = "fixture-ok";

const catalog = {
  models: [
    {
      slug: fixtureModel,
      display_name: "Fixture speed model",
      base_instructions: "Answer the fixture prompt directly.",
      default_reasoning_level: "low",
      supported_reasoning_levels: [{ effort: "low", description: "Fixture effort" }],
      shell_type: "disabled",
      visibility: "list",
      supported_in_api: true,
      priority: 0,
      service_tiers: [
        { id: "priority", name: "Fast", description: "Fixture Fast tier" },
        { id: "ultrafast", name: "Ultrafast", description: "Fixture Ultrafast tier" },
      ],
      support_verbosity: false,
      truncation_policy: { mode: "tokens", limit: 10_000 },
      experimental_supported_tools: [],
      prefer_websockets: false,
    },
  ],
};

export const speedCases = [
  {
    label: "inherit Fast",
    baseline: "fast",
    selection: undefined,
    appServerTier: undefined,
    wireTier: "priority",
  },
  {
    label: "override Fast with Standard",
    baseline: "fast",
    selection: "default",
    appServerTier: "default",
    wireTier: undefined,
  },
  {
    label: "inherit Standard",
    baseline: "default",
    selection: undefined,
    appServerTier: undefined,
    wireTier: undefined,
  },
  {
    label: "override Standard with Fast",
    baseline: "default",
    selection: "fast",
    appServerTier: "priority",
    wireTier: "priority",
  },
  {
    label: "override Standard with Ultrafast",
    baseline: "default",
    selection: "ultrafast",
    appServerTier: "ultrafast",
    wireTier: "ultrafast",
  },
] as const;

const stream = (answer: string) =>
  [
    { type: "response.created", response: { id: "fixture-response" } },
    {
      type: "response.output_item.done",
      item: {
        type: "message",
        id: "fixture-message",
        role: "assistant",
        phase: "final_answer",
        content: [{ type: "output_text", text: answer }],
      },
    },
    {
      type: "response.completed",
      response: {
        id: "fixture-response",
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
      },
    },
  ]
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");

type Fixture = Parameters<Parameters<typeof withLiveCodexFixture>[0]>[0];
type ProbeLaunch = Omit<Parameters<Fixture["start"]>[0], "env">;

export type ProbeFixture = Pick<Fixture, "close" | "cwd"> & {
  codex: string;
  env: Readonly<NodeJS.ProcessEnv & { CODEX_HOME: string }>;
  start(options: ProbeLaunch): ReturnType<Fixture["start"]>;
};

export async function captureSpeedRequest(
  baseline: (typeof speedCases)[number]["baseline"],
  exercise: (fixture: ProbeFixture) => Promise<void>,
  answers: string | readonly string[] = fixtureAnswer,
) {
  await access(codex, constants.X_OK);
  const requests: Record<string, unknown>[] = [];
  await withLiveCodexFixture(async ({ root, cwd, env, start, close }) => {
    const home = join(root, "home", ".codex");
    const provider = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        if (request.method !== "POST" || new URL(request.url).pathname !== "/v1/responses") {
          return new Response("Unexpected loopback request", { status: 404 });
        }
        const input = (await request.json()) as Record<string, unknown>;
        const answer = typeof answers === "string" ? answers : answers[requests.length];
        requests.push(input);
        if (answer === undefined) return new Response("Fixture answers exhausted", { status: 500 });
        return new Response(stream(answer), { headers: { "content-type": "text/event-stream" } });
      },
    });
    try {
      if (provider.url.origin !== `http://127.0.0.1:${provider.port}`) {
        throw new Error("The Codex test provider must use the fixture loopback address.");
      }
      const catalogPath = join(home, "model-catalog.json");
      await writeFile(catalogPath, JSON.stringify(catalog));
      await writeFile(
        join(home, "config.toml"),
        [
          `model = "${fixtureModel}"`,
          `model_catalog_json = ${JSON.stringify(catalogPath)}`,
          'model_provider = "fixture"',
          `service_tier = "${baseline}"`,
          'web_search = "disabled"',
          "[model_providers.fixture]",
          'name = "Loopback fixture"',
          `base_url = "${provider.url}v1"`,
          'wire_api = "responses"',
          "requires_openai_auth = false",
          "supports_websockets = false",
          "request_max_retries = 0",
          "stream_max_retries = 0",
          "[features]",
          "plugins = false",
          "fast_mode = true",
          "ultrafast_mode = true",
        ].join("\n"),
      );
      // Bind every child to this home and provider, including focused runs outside the managed suite.
      const probeEnv = Object.freeze({
        ...env,
        CODEX_HOME: home,
        CDX_CHORES_CODEX_PATH: codex,
        NO_PROXY: "127.0.0.1",
      });
      await exercise({
        codex,
        cwd,
        env: probeEnv,
        start: (options) => start({ ...options, env: probeEnv }),
        close,
      });
    } finally {
      await provider.stop(true);
    }
  });
  return requests;
}

export async function runSdkProbe({ codex, cwd, start }: ProbeFixture, selection?: string) {
  const driver = join(REPO_ROOT, "test/codex-benchmark/fixtures/sdk-speed-probe.ts");
  const result = await start({
    executable: "node",
    args: [driver, codex, cwd, fixturePrompt, ...(selection === undefined ? [] : [selection])],
    timeoutMs: 8_000,
  }).completion;
  if (!result.ok) {
    throw new Error(`SDK probe failed: ${lifecycleDiagnostic(result)}\n${result.stderr}`);
  }
  if (result.stdout.trim() !== fixtureAnswer)
    throw new Error(`Unexpected SDK reply: ${result.stdout}`);
}
