import { expect, test } from "bun:test";
import { Writable } from "node:stream";

import { createBenchmarkProgress } from "../../src/cli/codex-bench/progress";
import { resolveConfiguration } from "../../src/cli/configuration/resolution";
import { getDisplayWidth } from "../../src/cli/text-display-width";
import { createReflowingTerminalBlock } from "../../src/cli/tui/reflowing-block";
import { createCapturedRuntime } from "../helpers/cli-test-utils";

test.each([false, true])(
  "keeps trial counts and time through waiting, streaming, and resize (transient=%s)",
  (transient) => {
    const { runtime, stdout } = createCapturedRuntime({ colorEnabled: false });
    const chunks: string[] = [];
    const stderr = Object.assign(
      new Writable({
        write(chunk, _encoding, done) {
          chunks.push(String(chunk));
          done();
        },
      }),
      { isTTY: true, columns: 110 },
    );
    runtime.stderr = stderr;
    let elapsed = 0;
    const progress = createBenchmarkProgress(
      runtime,
      { models: ["fixture-model"], speeds: ["fast"], runs: 3 },
      { transient, now: () => elapsed },
    );
    try {
      expect(chunks.join("")).toBe(
        transient
          ? ""
          : "1 combination · 3 measured trials + 1 warm-up\nCodex session retention: keep (default)\n",
      );
      const selection = {
        model: "fixture-model",
        requestedSpeed: "fast" as const,
        provider: null,
        reasoningEffort: null,
        warmup: true,
        round: 0,
      };
      progress.start(selection);
      expect(chunks.at(-1)).toContain("[1/4]");
      expect(chunks.at(-1)).toContain("Fast requested · Warm-up · Waiting for text");
      expect(chunks.at(-1)).toContain("0.0 s");
      elapsed = 249;
      stderr.emit("resize");
      expect(chunks.at(-1)).not.toMatch(/[\u2800-\u28ff]/u);
      elapsed = 250;
      stderr.emit("resize");
      expect(chunks.at(-1)).toContain("Waiting for text ⠋");
      elapsed = 360;
      stderr.emit("resize");
      expect(chunks.at(-1)).toContain("Waiting for text ⠙");
      stderr.columns = 14;
      stderr.emit("resize");
      expect(chunks.at(-1)).toBe("[1/4] 0.4 s");
      stderr.columns = 110;
      progress.firstText();
      expect(chunks.at(-1)).toContain("Streaming");
      expect(chunks.at(-1)).not.toMatch(/[\u2800-\u28ff]/u);

      const beforeResize = chunks.length;
      elapsed = 2_500;
      stderr.columns = 25;
      stderr.emit("resize");
      expect(chunks.slice(beforeResize).join("")).toContain("\u001b[1B\r");
      const next = chunks.at(-1)!;
      expect(next).toBe("[1/4] Streaming · 2.5 s");
      expect(getDisplayWidth(next)).toBeLessThan(stderr.columns);

      stderr.columns = 110;
      stderr.emit("resize");
      expect(chunks.at(-1)).toBe(
        "\r[1/4] fixture-model · Fast requested · Warm-up · Streaming · 2.5 s elapsed\x1b[K",
      );
      progress.start({ ...selection, warmup: false, round: 1 });
      expect(chunks.at(-1)).toBe(
        "\r[2/4] fixture-model · Fast requested · Trial 1/3 · Waiting for text · 0.0 s elapsed\x1b[K",
      );
      expect(chunks.at(-1)).not.toMatch(/[\u2800-\u28ff]/u);
      expect(stdout.text).toBe("");
      expect(chunks.join("").match(/session retention/g) ?? []).toHaveLength(transient ? 0 : 1);
    } finally {
      progress.stop();
    }
    expect(chunks.slice(-3).join("")).toBe("\r\u001b[2K\r");
    expect(stderr.listenerCount("resize")).toBe(0);
    const finalLength = chunks.length;
    stderr.emit("resize");
    expect(chunks).toHaveLength(finalLength);
  },
);

test("prints the benchmark retention source once at the initial stderr width", () => {
  const full = "Codex session retention: delete (CLI)";
  const configuration = resolveConfiguration(
    { discovery: { mode: "disabled", platform: "linux", roots: [], sources: [] }, files: [] },
    { "codex-bench": { "session-retention": "delete" } },
  );
  for (const [columns, expected] of [
    [undefined, full],
    [full.length, full],
    [full.length - 1, "Retention: delete (CLI)"],
    [17, "Retention: delete\n(CLI)"],
  ] as const) {
    const { runtime, stdout, stderr } = createCapturedRuntime({ colorEnabled: false });
    runtime.configuration = configuration;
    Object.assign(stdout, { isTTY: true, columns: 100 });
    Object.assign(stderr, { isTTY: true, columns });
    const progress = createBenchmarkProgress(
      runtime,
      { models: [], speeds: [], runs: 3 },
      {
        sessionRetention: "delete",
      },
    );
    try {
      Object.assign(stderr, { columns: 100 });
      stderr.emit("resize");
      expect(stderr.text).toBe(`1 combination · 3 measured trials + 1 warm-up\n${expected}\n`);
      expect(stdout.text).toBe("");
    } finally {
      progress.stop();
    }
  }
});

test("clears each row when wide characters move to the next row after a shrink", () => {
  const { stdout } = createCapturedRuntime();
  const terminal = Object.assign(stdout, { columns: 12 }) as unknown as NodeJS.WriteStream;
  const frame = createReflowingTerminalBlock(terminal);
  frame.render(["aaＡＢ"], "aaＡＢ");
  // At three columns, aa leaves one cell, so each two-cell letter wraps to its own row.
  terminal.columns = 3;
  frame.clear();
  expect(stdout.text).toBe("aaＡＢ\r\x1b[2A\x1b[2K\x1b[1B\r\x1b[2K\x1b[1B\r\x1b[2K\r\x1b[2A");
});
