import { describe, expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { actionRenameBatch } from "../../../src/cli/actions/rename/batch";
import { actionRenameFile } from "../../../src/cli/actions/rename/file";
import { createRetentionNotice } from "../../../src/cli/interactive/session-retention";
import { runInteractiveHarness } from "../../cli-foundations/interactive-harness";
import { createCapturedRuntime, withTempFixtureDir } from "../../helpers/cli-test-utils";

describe("interactive rename routing", () => {
  test("waits for the first eligible rename analyzer and shows retention once across channels", async () => {
    await withTempFixtureDir("rename-retention", async (cwd) => {
      const { runtime, stderr } = createCapturedRuntime({ cwd });
      const directory = join(cwd, "inputs");
      await mkdir(directory);
      const events: string[] = [];
      stderr.on("write", (text) => events.push(text));
      const options = () => ({
        dryRun: true,
        codexImages: true,
        codexDocs: true,
        beforeCodexAnalysis: createRetentionNotice(runtime),
        codexImagesTitleSuggester: async () => {
          events.push("images");
          return { suggestions: [] };
        },
        codexDocsTitleSuggester: async () => {
          events.push("docs");
          return { suggestions: [] };
        },
      });

      await actionRenameBatch(runtime, { directory, ...options() });
      const path = join(directory, "animated.gif");
      await writeFile(path, "fixture");
      await actionRenameFile(runtime, { path, ...options() });
      expect(events).toEqual([]);

      await writeFile(join(directory, "photo.png"), "fixture");
      const document = join(directory, "notes.md");
      await writeFile(document, "fixture");
      await actionRenameBatch(runtime, { directory, ...options() });
      expect(events).toEqual(["Codex session retention: keep (default)\n", "images", "docs"]);

      events.length = 0;
      await actionRenameFile(runtime, { path: document, ...options() });
      expect(events).toEqual(["Codex session retention: keep (default)\n", "docs"]);
    });
  });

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

    // Selecting a scope alone cannot establish whether any file is eligible.
    expect(result.stderr).not.toContain("session retention");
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
