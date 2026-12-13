import { describe, expect, test } from "bun:test";

import { runInteractiveHarness } from "../../cli-foundations/interactive-harness";

describe("interactive rename routing", () => {
  test("uses the shortened custom template hint text", () => {
    const result = runInteractiveHarness({
      mode: "run",
      selectQueue: ["rename", "rename:file", "custom", "path_asc"],
      requiredPathQueue: ["README.md"],
      inputQueue: ["{date}-{stem}-{serial}", "1", ""],
      confirmQueue: [true, false],
    });

    expect(result.promptCalls).toContainEqual({
      kind: "input",
      message: "Template",
    });
  });

  test("forwards the session Codex timeout without enabling rename analyzers", () => {
    const result = runInteractiveHarness({
      mode: "run",
      captureCodexTimeouts: true,
      captureCodexExecution: true,
      selectQueue: ["rename", "rename:file", "default", "utc"],
      requiredPathQueue: ["README.md"],
      inputQueue: [""],
      confirmQueue: [true, false],
    });

    expect(result.stderr).not.toContain("session retention");
    expect(result.actionCalls).toContainEqual({
      name: "rename:file",
      options: expect.objectContaining({
        codexDocs: false,
        codexImages: false,
        codexTimeoutMs: 30_000,
        codexExecution: { reasoningEffort: "low" },
      }),
    });
    expect(
      result.promptCalls.every((call) => !call.message.toLowerCase().includes("timeout")),
    ).toBe(true);
  });

  test("forwards a configured session timeout to batch rename analyzers", () => {
    const result = runInteractiveHarness({
      mode: "run",
      codexTimeoutMs: 120_000,
      codexExecution: {
        model: "custom-model",
        provider: "custom-provider",
        reasoningEffort: "high",
      },
      selectQueue: ["rename", "rename:batch", "docs", "default", "utc", "summary", "docs"],
      requiredPathQueue: ["docs"],
      inputQueue: [""],
      confirmQueue: [false, true, true],
    });

    expect(result.stderr).toContain("Codex session retention: keep (default)\n");
    expect(result.actionCalls).toContainEqual({
      name: "rename:batch",
      options: expect.objectContaining({
        codexDocs: true,
        codexImages: false,
        codexTimeoutMs: 120_000,
        codexExecution: {
          model: "custom-model",
          provider: "custom-provider",
          reasoningEffort: "high",
        },
      }),
    });
  });
});
