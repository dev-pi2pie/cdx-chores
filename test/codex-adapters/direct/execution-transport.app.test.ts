import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { unlink } from "node:fs/promises";
import { join } from "node:path";

import { sdkRecorderPreload, withSdkRecorder, type SdkRecorder } from "./fixtures/sdk-recorder";

// A fresh process prevents another suite's SDK module mock from hiding transport bugs.
function runTransportProbe(
  recorder: SdkRecorder,
  mode: "capture" | "mismatch" | "invalid",
  requests?: unknown[],
  explicitPath?: string,
) {
  const probe = join(import.meta.dir, "fixtures/transport-probe.ts");
  const previous = process.env.CODEX_API_KEY;
  try {
    process.env.CODEX_API_KEY = "synthetic-caller-secret";
    return execFileSync(
      process.execPath,
      [
        "--no-env-file",
        "--preload",
        sdkRecorderPreload,
        probe,
        JSON.stringify({ mode, requests, explicitPath }),
      ],
      {
        cwd: recorder.cwd,
        env: recorder.env(explicitPath),
        encoding: "utf8",
        timeout: 10_000,
      },
    );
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
  return JSON.parse(runTransportProbe(recorder, "capture", requests, explicitPath));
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
      expect(configArguments(args!).sort()).toEqual([
        'approval_policy="never"',
        'model_reasoning_effort="low"',
        "sandbox_workspace_write.network_access=true",
        'web_search="disabled"',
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
      const message = runTransportProbe(recorder, "mismatch");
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
      const message = runTransportProbe(recorder, "invalid");
      expect(message).toContain("reasoning");
      expect(recorder.readArgs()).toEqual([]);
    });
  });
});
