import { setTimeout as delay } from "node:timers/promises";

import { withCodexReadOnlyThread } from "../../../src/adapters/codex/shared";

import { requireSyntheticServer } from "./synthetic-launch";

const [scenario, selected] = process.argv.slice(2);
const executable = requireSyntheticServer(process.cwd(), process.env.CODEX_HOME, selected, true);
const abort = new AbortController();
const sessionRetention = scenario === "delete-close-error" ? "delete" : "archive";
try {
  const result = await withCodexReadOnlyThread(
    process.cwd(),
    {
      codexPathOverride: executable,
      ...(scenario === "default-keep" ? {} : { codexExecution: { sessionRetention } }),
    },
    async (thread) => {
      const turn = thread.run("Run the synthetic probe.", { signal: abort.signal });
      if (scenario === "cancelled") {
        // Wait until the SDK itself has observed the thread.started event.
        while (!thread.id) await delay(10);
        abort.abort();
      }
      const result = await turn;
      if (scenario === "work-error" || scenario === "delete-close-error")
        throw new Error("Original helper error.");
      return result;
    },
  );
  console.log(result.finalResponse);
} catch (error) {
  console.log(error instanceof Error ? error.message : String(error));
}
