import { requireReadyProvider } from "./loopback";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { globSync } from "node:fs";
import { basename, join } from "node:path";

import { withCodexReadOnlyThread } from "../../../src/adapters/codex/shared";
import { draftDataQueryWithCodex } from "../../../src/cli/data-query/runner";

const [scenario, fixturePrompt, fixtureAnswer] = process.argv.slice(2);
const cwd = process.cwd();
const { CODEX_HOME: home } = await requireReadyProvider(cwd, process.env);

assert(scenario === "one-shot" || scenario === "reuse");
assert(fixturePrompt && fixtureAnswer);
execFileSync("git", ["init", "--quiet"], { cwd });

const active = () => globSync(join(home, "sessions", "**", "rollout-*.jsonl")).sort();
const archived = () => globSync(join(home, "archived_sessions", "rollout-*.jsonl")).sort();

if (scenario === "one-shot") {
  await withCodexReadOnlyThread(cwd, {}, async (thread) => {
    const turn = await thread.run(fixturePrompt);
    assert.equal(turn.finalResponse, fixtureAnswer);
  });
  const sentinel = active();
  assert.equal(sentinel.length, 1);
  const draft = await draftDataQueryWithCodex({
    codexExecution: { speed: "fast", sessionRetention: "delete" },
    format: "csv",
    intent: "Read the value",
    introspection: { columns: [], sampleRows: [], truncated: false },
    workingDirectory: cwd,
  });
  assert.deepEqual(draft, {
    draft: { sql: "SELECT value FROM file", reasoningSummary: "Read value." },
  });
  assert.deepEqual(active(), sentinel);
  assert.deepEqual(archived(), []);
} else {
  const rollout = await withCodexReadOnlyThread(
    cwd,
    { codexExecution: { speed: "standard", sessionRetention: "archive" } },
    async (thread) => {
      assert.equal((await thread.run(fixturePrompt)).finalResponse, fixtureAnswer);
      const threadId = thread.id;
      assert(threadId);
      const afterFirst = active();
      assert.equal(afterFirst.length, 1);
      assert.deepEqual(archived(), []);
      assert.equal(
        (await thread.run("Continue with the same answer.")).finalResponse,
        fixtureAnswer,
      );
      assert.equal(thread.id, threadId);
      assert.deepEqual(active(), afterFirst);
      assert.deepEqual(archived(), []);
      return basename(afterFirst[0]!);
    },
  );
  assert.deepEqual(active(), []);
  assert.deepEqual(
    archived().map((path) => basename(path)),
    [rollout],
  );
}
