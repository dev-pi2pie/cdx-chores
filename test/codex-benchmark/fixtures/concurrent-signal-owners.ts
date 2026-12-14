import { runCodexBenchmark } from "../../../src/adapters/codex/benchmark";
import { inspectCodexBenchmark } from "../../../src/cli/doctor/codex-benchmark";

import { dirname } from "node:path";
import { requireSyntheticServer } from "./synthetic-launch";

const cwd = process.cwd();
const { CODEX_HOME, CDX_CHORES_CODEX_PATH, FIXTURE_SECOND_HOME, FIXTURE_SECOND_EXECUTABLE } =
  process.env;
requireSyntheticServer(cwd, CODEX_HOME, CDX_CHORES_CODEX_PATH);
if (!FIXTURE_SECOND_HOME || FIXTURE_SECOND_HOME === CODEX_HOME)
  throw new Error("Expected a second synthetic Codex server.");
requireSyntheticServer(
  dirname(FIXTURE_SECOND_HOME),
  FIXTURE_SECOND_HOME,
  FIXTURE_SECOND_EXECUTABLE,
);
await Promise.all([
  runCodexBenchmark({ cwd, env: process.env, models: [], speeds: [], runs: 1, prompt: "fixture" }),
  inspectCodexBenchmark(cwd, {
    ...process.env,
    CODEX_HOME: FIXTURE_SECOND_HOME,
    CDX_CHORES_CODEX_PATH: FIXTURE_SECOND_EXECUTABLE,
  }),
]);
