import { expect, test } from "bun:test";
import { join } from "node:path";

import { lifecycleDiagnostic } from "../codex-info/live-fixture";
import { buildNodeCaller } from "./fixtures/runner";
import { captureSpeedRequest, fixtureAnswer, fixturePrompt } from "./fixtures/speed-provider";

const cases = [
  {
    label: "delete only the one-shot data-query thread after capturing its answer",
    scenario: "one-shot",
    baseline: "default",
    answers: [
      fixtureAnswer,
      JSON.stringify({ sql: "SELECT value FROM file", reasoning_summary: "Read value." }),
    ],
    wireTiers: [undefined, "priority"],
  },
  {
    label: "archive a reused SDK thread after the second turn and final release",
    scenario: "reuse",
    baseline: "fast",
    answers: fixtureAnswer,
    wireTiers: [undefined, undefined],
  },
] as const;

test.each(cases)(
  "SDK retention can $label",
  async ({ scenario, baseline, answers, wireTiers }) => {
    const requests = await captureSpeedRequest(
      baseline,
      async ({ cwd, env, start }) => {
        const driverPath = await buildNodeCaller(
          join(import.meta.dir, "fixtures", "sdk-retention-probe.ts"),
          cwd,
        );
        const result = await start({
          executable: "node",
          args: [driverPath, scenario, fixturePrompt, fixtureAnswer],
          env,
          timeoutMs: 12_000,
        }).completion;
        expect(result.ok, `${lifecycleDiagnostic(result)}\n${result.stderr}`).toBe(true);
        expect(result.stderr).toBe("");
      },
      answers,
    );
    expect(requests.map((request) => request.service_tier)).toEqual([...wireTiers]);
  },
  20_000,
);
