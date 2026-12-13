import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { unlink } from "node:fs/promises";
import { join } from "node:path";

import { REPO_ROOT } from "../../helpers/cli-test-utils";
import { sdkRecorderPreload, withSdkRecorder, type SdkRecorder } from "./fixtures/sdk-recorder";

// A fresh process prevents another suite's SDK module mock from hiding transport bugs.
function runTransportProbe(recorder: SdkRecorder, source: string, explicitPath?: string) {
  const probe = `
    if (process.env.CODEX_API_KEY || process.env.OPENAI_API_KEY) {
      throw new Error("Transport child received caller credentials.");
    }
    import { startCodexReadOnlyThread } from ${JSON.stringify(join(REPO_ROOT, "src/adapters/codex/shared.ts"))};
    ${source}
  `;
  const previous = process.env.CODEX_API_KEY;
  try {
    process.env.CODEX_API_KEY = "synthetic-caller-secret";
    return execFileSync(process.execPath, ["--preload", sdkRecorderPreload, "--eval", probe], {
      cwd: recorder.cwd,
      env: recorder.env(explicitPath),
      encoding: "utf8",
      timeout: 10_000,
    });
  } finally {
    if (previous === undefined) delete process.env.CODEX_API_KEY;
    else process.env.CODEX_API_KEY = previous;
  }
}

function captureArguments(
  recorder: SdkRecorder,
  requests: unknown[],
  explicitPath?: string,
): string[][] {
  const source = `
    const results = [];
    for (const codexExecution of ${JSON.stringify(requests)}) {
      const thread = await startCodexReadOnlyThread(process.cwd(), {
        codexExecution: codexExecution === null ? undefined : codexExecution,
        codexPathOverride: ${JSON.stringify(explicitPath)},
      });
      const result = await thread.run("synthetic transport check");
      results.push(JSON.parse(result.finalResponse));
    }
    process.stdout.write(JSON.stringify(results));
  `;
  return JSON.parse(runTransportProbe(recorder, source, explicitPath));
}

function configArguments(args: string[]): string[] {
  return args.flatMap((argument, index) => (argument === "--config" ? [args[index + 1]!] : []));
}

describe("Codex execution SDK transport", () => {
  test("preserves defaults, factory protections, and inherited service tier", async () => {
    await withSdkRecorder((recorder) => {
      const [args] = captureArguments(recorder, [null]);
      expect(args).toBeDefined();
      expect(args!.slice(0, 2)).toEqual(["exec", "--experimental-json"]);
      expect(args).not.toContain("--model");
      expect(args!.slice(args!.indexOf("--sandbox"), args!.indexOf("--sandbox") + 2)).toEqual([
        "--sandbox",
        "read-only",
      ]);
      expect(args![args!.indexOf("--cd") + 1]).toBe(recorder.cwd);
      expect(configArguments(args!)).toEqual([
        'model_reasoning_effort="low"',
        "sandbox_workspace_write.network_access=true",
        'web_search="disabled"',
        'approval_policy="never"',
      ]);
    });
  });

  test("maps individual and combined overrides without leaking into later invocations", async () => {
    await withSdkRecorder((recorder) => {
      const provider = 'Company_"quoted"\\provider';
      const results = captureArguments(
        recorder,
        [
          { model: "Custom/Model" },
          { provider },
          { model: "Other Model", provider: "company", reasoningEffort: "high" },
          null,
        ],
        recorder.executable,
      );
      expect(results[0]![results[0]!.indexOf("--model") + 1]).toBe("Custom/Model");
      expect(configArguments(results[0]!)).not.toContainEqual(
        expect.stringContaining("model_provider"),
      );
      expect(results[1]).not.toContain("--model");
      expect(configArguments(results[1]!)).toContain(`model_provider=${JSON.stringify(provider)}`);
      expect(results[2]![results[2]!.indexOf("--model") + 1]).toBe("Other Model");
      expect(configArguments(results[2]!)).toContain('model_provider="company"');
      expect(configArguments(results[2]!)).toContain('model_reasoning_effort="high"');
      expect(results[3]).not.toContain("--model");
      expect(configArguments(results[3]!)).toContain('model_reasoning_effort="low"');
      expect(configArguments(results[3]!)).not.toContainEqual(
        expect.stringContaining("model_provider"),
      );
      for (const args of results) {
        expect(args.join("\n")).not.toMatch(/service_tier|fast_mode/);
      }
    });
  });

  test("rejects mismatched or missing recorders before launch", async () => {
    await withSdkRecorder(async (recorder) => {
      // Simulate the SDK receiving the wrong path after the parent already validated the fixture.
      const message = runTransportProbe(
        recorder,
        `
        process.env.CDX_CHORES_CODEX_PATH = "./unexpected-synthetic-executable";
        const thread = await startCodexReadOnlyThread(process.cwd());
        try {
          await thread.run("synthetic transport check");
          process.exitCode = 1;
        } catch (error) { process.stdout.write(error.message); }
      `,
      );
      expect(message).toContain("Refusing a launch outside the synthetic SDK recorder");
      expect(() => captureArguments(recorder, [null], process.execPath)).toThrow(
        "synthetic SDK recorder",
      );
      await unlink(recorder.executable);
      expect(() => captureArguments(recorder, [null])).toThrow("ENOENT");
      expect(recorder.readArgs()).toEqual([]);
    });
  });

  test("rejects invalid direct factory inputs before SDK startup", async () => {
    await withSdkRecorder((recorder) => {
      const message = runTransportProbe(
        recorder,
        `
        try {
          await startCodexReadOnlyThread(process.cwd(), {
            codexExecution: { reasoningEffort: "unsupported" },
          });
          process.exitCode = 1;
        } catch (error) { process.stdout.write(error.message); }
      `,
      );
      expect(message).toContain("reasoning");
      expect(recorder.readArgs()).toEqual([]);
    });
  });
});
