import { expect, test } from "bun:test";
import { join } from "node:path";
import { buildNodeCaller } from "./fixtures/runner";

import {
  captureSpeedRequest,
  fixtureModel,
  fixturePrompt,
  fixtureAnswer,
  runSdkProbe,
  speedCases,
} from "./fixtures/speed-provider";

test.each(speedCases)(
  "SDK sends the selected tier: $label",
  async ({ baseline, selection, wireTier }) => {
    const requests = await captureSpeedRequest(baseline, (fixture) =>
      runSdkProbe(fixture, selection),
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ model: fixtureModel });
    expect(requests[0]?.service_tier).toBe(wireTier);
  },
  15_000,
);

test("both SDK drivers reject a reused port before sending a prompt", async () => {
  const requests = await captureSpeedRequest(
    "default",
    async (fixture) => {
      const diagnostic = "Unexpected Codex fixture provider.";
      await expect(runSdkProbe(fixture)).rejects.toThrow(diagnostic);
      const driver = await buildNodeCaller(
        join(import.meta.dir, "fixtures/sdk-retention-probe.ts"),
        fixture.cwd,
      );
      const result = await fixture.start({
        executable: "node",
        args: [driver, "one-shot", fixturePrompt, fixtureAnswer],
        timeoutMs: 8000,
      }).completion;
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(diagnostic);
    },
    [],
    "stale",
  );
  expect(requests).toEqual([]);
}, 20000);
