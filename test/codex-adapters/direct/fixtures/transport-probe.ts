import { spawn } from "node:child_process";
import { startCodexReadOnlyThread } from "../../../../src/adapters/codex/shared";

if (!Reflect.has(spawn, "sdkRecorderGuard"))
  throw new Error("Missing synthetic Codex launch guard.");

const { mode, requests, explicitPath } = JSON.parse(process.argv[2]!);
if (mode === "capture") {
  const results = [];
  for (const execution of requests) {
    const thread = await startCodexReadOnlyThread(process.cwd(), {
      codexExecution: execution ?? undefined,
      codexPathOverride: explicitPath,
    });
    const result = await thread.run("synthetic transport check");
    results.push(JSON.parse(result.finalResponse));
  }
  process.stdout.write(JSON.stringify(results));
} else {
  try {
    if (mode === "mismatch") {
      process.env.CDX_CHORES_CODEX_PATH = "./unexpected-synthetic-executable";
      const thread = await startCodexReadOnlyThread(process.cwd());
      await thread.run("synthetic transport check");
    } else {
      await startCodexReadOnlyThread(process.cwd(), {
        // @ts-expect-error Exercise runtime validation of unsupported caller input.
        codexExecution: { reasoningEffort: "unsupported" },
      });
    }
    process.exitCode = 1;
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    process.stdout.write(error.message);
  }
}
