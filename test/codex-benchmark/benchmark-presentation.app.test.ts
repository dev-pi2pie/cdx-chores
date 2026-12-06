import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { getDisplayWidth } from "../../src/cli/text-display-width";
import { REPO_ROOT } from "../helpers/cli-test-utils";
import {
  buildNodeCaller,
  startCliBenchmark,
  withRunnerFixture,
  withStderrTtyPreload,
} from "./fixtures/runner";

const startup = "1 combination · 1 measured trial + 1 warm-up\n";

test("compact output counts case occurrences in progress and merges repeated pairs in the table", async () => {
  await withRunnerFixture({}, async ({ options }) => {
    const result = await startCliBenchmark(options, [
      "--case",
      "model-a=fast",
      "--case",
      "model-b=standard",
      "--case",
      "model-a=fast",
      "--compact",
      "--no-color",
    ]).completion;
    expect(result.ok).toBe(true);
    expect(result.stderr).toBe("3 combinations · 3 measured trials + 3 warm-ups\n");
    expect(
      result.stdout
        .split("\n")
        .filter((line) => line.startsWith("model-"))
        .map((line) => line.trim().split(/ {2,}/).slice(0, 4)),
    ).toEqual([
      ["model-a", "Fast", "Inherited (Medium)", "2/2"],
      ["model-b", "Standard", "Inherited (Medium)", "1/1"],
    ]);
  });
});

test.each([false, true])(
  "reports inherited settings per measured row (compact=%s)",
  async (compact) => {
    const fastLow = { serviceTier: "priority", reasoningEffort: "low" };
    const ultraHigh = { serviceTier: "ultrafast", reasoningEffort: "high" };
    await withRunnerFixture(
      {
        threadSettings: [
          // All warm-ups differ from the known measured values.
          ultraHigh,
          ultraHigh,
          ultraHigh,
          ultraHigh,
          fastLow,
          {},
          fastLow,
          fastLow,
          fastLow,
          {},
          {},
          ultraHigh,
        ],
      },
      async ({ options }) => {
        const run = await startCliBenchmark({ ...options, runs: 2 }, [
          "--case",
          "known=inherit",
          "--case",
          "missing=inherit",
          "--case",
          "partial=inherit",
          "--case",
          "mixed=inherit",
          ...(compact ? ["--compact"] : []),
          "--no-color",
        ]).completion;
        expect(run.ok).toBe(true);
        expect(run.stdout).toContain(compact ? "Effort" : "Reasoning effort");
        const rows = run.stdout
          .split("\n")
          .filter((line) => /^(known|missing|partial|mixed) /u.test(line));
        expect(rows.map((line) => line.split(/ {2,}/).slice(0, 4))).toEqual([
          ["known", "Inherited (configured Fast)", "Inherited (Low)", "2/2"],
          ["missing", "Inherited", "Inherited", "2/2"],
          ["partial", "Inherited (configured Fast, partial)", "Inherited (Low, partial)", "2/2"],
          ["mixed", "Inherited (Mixed)", "Inherited (Mixed)", "2/2"],
        ]);
      },
    );
  },
);

test("excludes a failed measured trial from inherited settings", async () => {
  const fastLow = { serviceTier: "priority", reasoningEffort: "low" };
  const ultraHigh = { serviceTier: "ultrafast", reasoningEffort: "high" };
  await withRunnerFixture(
    { failThread: 3, threadSettings: [fastLow, fastLow, ultraHigh] },
    async ({ options }) => {
      const run = await startCliBenchmark({ ...options, runs: 2 }, ["--compact", "--no-color"])
        .completion;
      expect(run.exitCode).toBe(1);
      expect(run.stderr).toContain("fixture inference failed");
      expect(run.stdout).toMatch(
        /^Inherited +Inherited \(configured Fast\) +Inherited \(Low\) +1\/2 /mu,
      );
    },
  );
});

test.each([
  { selector: "case", compact: false },
  { selector: "case", compact: true },
  { selector: "matrix", compact: false },
  { selector: "matrix", compact: true },
])(
  "shows requested speed and the expected report notes ($selector, compact=$compact)",
  async ({ selector, compact }) => {
    const configured = { serviceTier: "priority", reasoningEffort: "low" };
    await withRunnerFixture({ threadSettings: [configured, configured] }, async ({ options }) => {
      const run = await startCliBenchmark(options, [
        ...(selector === "case"
          ? ["--case", "model-a=standard"]
          : ["--codex-model", "model-a", "--codex-speed", "standard"]),
        "--codex-reasoning-effort",
        "high",
        ...(compact ? ["--compact"] : []),
        "--no-color",
      ]).completion;
      expect(run.ok).toBe(true);
      expect(run.stdout).toMatch(/^Model +Requested speed +/mu);
      expect(run.stdout).toMatch(/^model-a +Standard +High +1\/1 /mu);
      expect(run.stdout).not.toMatch(/served speed (?:is )?unknown/iu);
      if (compact) {
        expect(run.stdout.split("\n").slice(1)).toEqual([
          expect.stringMatching(/^model-a +Standard +High +1\/1 /u),
          "",
        ]);
      } else {
        expect(run.stdout).toEndWith(
          "\nCodex first token can precede visible text.\n" +
            "Turn output tok/s includes reasoning tokens and uses the full turn duration.\n\n" +
            "Prompt source · built-in sample\n",
        );
      }
    });
  },
);

function usageRows(stdout: string): string[][] {
  return stdout
    .split("Reported token usage\n")[1]!
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/ {2,}/));
}

test("switches to labeled blocks through the Node CLI when the compact table would wrap", async () => {
  await withRunnerFixture({}, async ({ options, start }) => {
    const caller = await buildNodeCaller(join(REPO_ROOT, "src/bin.ts"), options.cwd);
    const run = (nodeOptions: string[] = []) =>
      start({
        executable: "node",
        args: [
          ...nodeOptions,
          caller,
          "codex-bench",
          "--runs",
          "1",
          "--case",
          "model-a=fast",
          "--case",
          "model-b=ultrafast",
          "--compact",
          "--no-color",
        ],
        cwd: options.cwd,
        env: options.env ?? process.env,
        timeoutMs: 5_000,
        graceMs: 600,
        cleanupMs: 1_500,
      }).completion;

    const redirected = await run();
    expect(redirected.exitCode).toBe(0);
    expect(redirected.stdout).toMatch(/^Model +Requested speed +/u);
    expect(redirected.stdout).toMatch(/^model-a +Fast +Inherited \(Medium\) +1\/1 /mu);
    const width = Math.max(...redirected.stdout.split("\n").map(getDisplayWidth));
    const preload = join(options.cwd, "narrow-stdout.mjs");
    await writeFile(
      preload,
      `Object.defineProperties(process.stdout, { isTTY: { value: true }, columns: { value: ${width - 1} } });`,
    );

    const narrow = await run(["--import", preload]);
    expect(narrow.exitCode).toBe(0);
    expect(narrow.stdout).toContain(
      "Model: model-a\nRequested speed: Fast\nEffort: Inherited (Medium)\nDone: 1/1\n" +
        "First token (s): 0.20\nOutput tok/s: 100.0\nTurn (s): 0.80\n",
    );
    expect(narrow.stdout).toContain(
      "Model: model-b\nRequested speed: Ultrafast\nEffort: Inherited\nDone: 0/1\n" +
        "First token (s): —\nOutput tok/s: —\nTurn (s): —\n",
    );
    expect(narrow.stdout).toEndWith("Turn (s): —\n");
    expect(narrow.stderr).toBe(redirected.stderr);
  });
});

test.each(["prompt source", "prompt text", "token totals"] as const)(
  "keeps each compact layout with long %s",
  async (section) => {
    const usage = { total_tokens: 1_000_000_000_000_000 };
    await withRunnerFixture({ usageSnapshots: [usage, usage] }, async ({ options }) => {
      const args = ["--compact", "--no-color"];
      const baseline = await startCliBenchmark(options, args).completion;
      expect(baseline.exitCode).toBe(0);
      const columns = getDisplayWidth(baseline.stdout.split("\n")[0]!);
      const preload = join(options.cwd, "stdout-tty.mjs");

      let optionalLine: string;
      if (section === "token totals") {
        args.push("--show-token-usage");
        optionalLine =
          "Tokens · 1,000,000,000,000,000 warm-up (partial) · " +
          "1,000,000,000,000,000 measured (partial) · 2,000,000,000,000,000 total (partial)";
      } else {
        const longText = "x".repeat(columns + 10);
        const file = section === "prompt source" ? `${longText}.txt` : "prompt.txt";
        await writeFile(join(options.cwd, file), longText);
        args.push("--prompt-file", file);
        if (section === "prompt text") args.push("--show-prompt");
        optionalLine = section === "prompt source" ? `Prompt source · ${file}` : longText;
      }

      expect(getDisplayWidth(optionalLine)).toBeGreaterThan(columns);
      for (const width of [columns, columns - 1]) {
        await writeFile(
          preload,
          `Object.defineProperties(process.stdout, { isTTY: { value: true }, columns: { value: ${width} } });`,
        );
        const run = await startCliBenchmark(options, args, preload).completion;
        expect(run.exitCode).toBe(0);
        if (width === columns) {
          expect(run.stdout).toStartWith(`${baseline.stdout}\n`);
        } else {
          expect(run.stdout).toStartWith("Model: Inherited\n");
          expect(run.stdout).toMatch(/\nTurn \(s\): [^\n]+\n\n/u);
        }
        expect(run.stdout).not.toMatch(/^Medians$/mu);
        expect(run.stdout.split("\n")).toContain(optionalLine);
        if (section === "prompt source") expect(run.stdout).not.toContain("\nPrompt\n");
      }
    });
  },
);

test("redirects startup and running partial usage to stderr, with prompt and totals on stdout", async () => {
  await withRunnerFixture({ usageSnapshots: [{ input_tokens: 45 }] }, async ({ options }) => {
    await writeFile(join(options.cwd, "prompt.txt"), "Fixture prompt\n\u001b[31m");
    const run = await startCliBenchmark(options, [
      "--prompt-file",
      "prompt.txt",
      "--show-prompt",
      "--show-token-usage",
    ]).completion;
    expect(run.ok).toBe(true);
    expect(run.stdout).toContain("Requested speed");
    expect(run.stdout).toContain("Prompt\nFixture prompt\n\\u001b[31m");
    expect(usageRows(run.stdout)).toEqual([
      ["Request", "Model", "Requested speed", "Input", "Output", "Total"],
      ["Warm-up (partial)", "model-a", "Inherited", "45", "—", "—"],
      ["Trial 1/1", "model-a", "Inherited", "150", "80", "230"],
      ["Warm-up subtotal (partial)", "45", "—", "—"],
      ["Measured subtotal", "150", "80", "230"],
      ["Invocation total (partial)", "195", "80", "230"],
    ]);
    expect(run.stderr).toBe(
      startup +
        "Warm-up · model-a · Inherited · reported — (partial) · cumulative — (partial)\n" +
        "Trial 1/1 · model-a · Inherited · reported 230 tokens · cumulative 230 tokens (partial)\n",
    );
    expect(run.stderr).not.toContain("Waiting for text");
    expect(run.stderr).not.toContain("\u001b");
    expect(run.stdout).not.toContain("\u001b");
  });
});

test("reconciles partial measured usage and warm-up subtotals across models and speeds", async () => {
  const usage = { input_tokens: 1_000, output_tokens: 0, total_tokens: 1_000 };
  await withRunnerFixture(
    {
      usageSnapshots: [usage, usage, usage, { input_tokens: 125, output_tokens: 0 }, null, usage],
    },
    async ({ options }) => {
      const run = await startCliBenchmark(options, [
        "--codex-model",
        "model-a",
        "--codex-model",
        "model-b",
        "--codex-speed",
        "standard",
        "--codex-speed",
        "ultrafast",
        "--show-token-usage",
      ]).completion;
      expect(run.ok).toBe(true);
      expect(usageRows(run.stdout)).toEqual([
        ["Request", "Model", "Requested speed", "Input", "Output", "Total"],
        ["Warm-up", "model-a", "Standard", "1,000", "0", "1,000"],
        ["Warm-up", "model-a", "Ultrafast", "1,000", "0", "1,000"],
        ["Warm-up", "model-b", "Standard", "1,000", "0", "1,000"],
        ["Trial 1/1 (partial)", "model-a", "Standard", "125", "0", "—"],
        ["Trial 1/1 (partial)", "model-a", "Ultrafast", "—", "—", "—"],
        ["Trial 1/1", "model-b", "Standard", "1,000", "0", "1,000"],
        ["Warm-up subtotal", "3,000", "0", "3,000"],
        ["Measured subtotal (partial)", "1,125", "0", "1,000"],
        ["Invocation total (partial)", "4,125", "0", "4,000"],
      ]);
      expect(run.stderr).toContain(
        "Trial 1/1 · model-a · Standard · reported — (partial) · cumulative 3,000 tokens (partial)",
      );
      expect(run.stderr).toContain(
        "Trial 1/1 · model-b · Standard · reported 1,000 tokens · cumulative 4,000 tokens (partial)",
      );
    },
  );
});

test.each(["matching", "unrelated"] as const)(
  "keeps compact TTY progress concise during %s text events",
  async (streamText) => {
    await withRunnerFixture({ streamText }, async ({ options }) => {
      const preload = await withStderrTtyPreload(options.cwd);
      const run = await startCliBenchmark(
        options,
        ["--compact", "--no-color", "--show-token-usage"],
        preload,
      ).completion;
      expect(run.ok).toBe(true);
      expect(run.stdout).toContain("Tokens · 230 warm-up · 230 measured · 460 total");
      expect(run.stdout).not.toContain("\u001b");
      expect(run.stderr.startsWith(startup)).toBe(true);
      expect(run.stderr).toContain("Waiting for text");
      expect(run.stderr.includes("Streaming")).toBe(streamText === "matching");
      expect(run.stderr).not.toContain("private fixture chunk");
      expect(run.stderr).not.toContain("reported 230 tokens");
      expect(run.stderr.endsWith("\r\u001b[2K\r")).toBe(true);
    });
  },
);

test("compact keeps partial totals in the report and emits only startup on redirected stderr", async () => {
  await withRunnerFixture({ usageSnapshots: [null] }, async ({ options }) => {
    const run = await startCliBenchmark(options, ["--compact", "--show-token-usage"]).completion;
    expect(run.ok).toBe(true);
    expect(run.stdout).toMatch(
      /Inherited +Inherited +Inherited \(Medium\) +1\/1 +0\.20 +100\.0 +0\.80/u,
    );
    expect(run.stdout).toContain(
      "Tokens · — warm-up (partial) · 230 measured · 230 total (partial)",
    );
    expect(run.stdout).not.toContain("Reported token usage");
    expect(run.stderr).toBe(startup);
  });
});

test("clears transient JSON progress before writing the report with prompt and usage", async () => {
  await withRunnerFixture(
    { streamText: "matching", holdWarmupText: true },
    async ({ options, home }) => {
      const writesPath = join(options.cwd, "cli-writes.jsonl");
      const preload = await withStderrTtyPreload(options.cwd, writesPath);
      await writeFile(join(options.cwd, "task.txt"), "Fixture prompt\n");
      const child = startCliBenchmark(
        options,
        [
          "--json",
          "--compact",
          "--show-token-usage",
          "--prompt-file",
          "./task.txt",
          "--show-prompt",
        ],
        preload,
      );
      async function readWrites() {
        const text = await readFile(writesPath, "utf8").catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return "";
          throw error;
        });
        return text
          .split("\n")
          .slice(0, -1)
          .map((line) => JSON.parse(line) as { name: string; text: string });
      }
      async function waitForWarmup(match: (lines: string[]) => boolean) {
        const deadline = performance.now() + 2_500;
        while (performance.now() < deadline) {
          const lines = (await readWrites())
            .filter(({ name, text }) => name === "stderr" && text.includes("[1/2]"))
            .map(({ text }) => text);
          if (match(lines)) return lines;
          await Bun.sleep(10);
        }
        throw new Error("Timed out observing the expected warm-up progress.");
      }

      const braille = /[\u2800-\u28ff]/gu;
      try {
        const waiting = await waitForWarmup(
          (lines) => new Set(lines.flatMap((line) => line.match(braille) ?? [])).size >= 2,
        );
        expect(waiting.every((line) => line.includes("Waiting for text"))).toBe(true);
        await writeFile(join(home, "release-first-text"), "");
        const streamed = await waitForWarmup(
          (lines) => lines.filter((line) => line.includes("Streaming")).length >= 2,
        );
        const firstText = streamed.findIndex((line) => line.includes("Streaming"));
        expect(streamed.slice(firstText).join("")).not.toMatch(braille);
        await writeFile(join(home, "release-streaming-turn"), "");
      } catch (error) {
        child.shutdown();
        await child.completion;
        throw error;
      }
      const run = await child.completion;
      expect(run.ok).toBe(true);
      const report = JSON.parse(run.stdout);
      expect(report.run.completedMeasuredTrials).toBe(1);
      expect(report.tokenUsage).toMatchObject({ totals: { totalTokens: 460 } });
      expect(report.prompt).toEqual({
        source: "file",
        path: "./task.txt",
        text: "Fixture prompt\n",
      });
      expect(run.stderr).toContain("Waiting for text");
      expect(run.stderr).toContain("Streaming");
      expect(run.stderr).not.toContain("private fixture chunk");
      expect(run.stderr).not.toContain(startup.trim());
      expect(run.stderr).not.toContain("reported 230 tokens");

      const writes = await readWrites();
      const reportWrite = writes.findIndex(({ name }) => name === "stdout");
      expect(reportWrite).toBeGreaterThan(0);
      expect(
        writes
          .slice(0, reportWrite)
          .map(({ text }) => text)
          .join(""),
      ).toBe(run.stderr);
      expect(writes.slice(reportWrite).every(({ name }) => name === "stdout")).toBe(true);
      expect(run.stderr.endsWith("\r\x1b[2K\r")).toBe(true);
    },
  );
});

test.each(["TTY", "redirected", "--no-color", "NO_COLOR"] as const)(
  "mixed-speed JSON reports warnings with the stderr color policy for %s",
  async (mode) => {
    await withRunnerFixture({}, async ({ options }) => {
      const preload = mode === "redirected" ? undefined : await withStderrTtyPreload(options.cwd);
      const run = await startCliBenchmark(
        mode === "NO_COLOR" ? { ...options, env: { ...options.env, NO_COLOR: "" } } : options,
        [
          "--json",
          "--codex-model",
          "model-b",
          "--codex-speed",
          "ultrafast",
          "--codex-speed",
          "standard",
          ...(mode === "--no-color" ? ["--no-color"] : []),
        ],
        preload,
      ).completion;
      expect(run.ok).toBe(true);
      const warning = " (model-b/ultrafast): model-b does not advertise ultrafast.";
      const label = mode === "TTY" ? "\x1b[33munavailable\x1b[39m" : "unavailable";
      if (preload) {
        expect(run.stderr).toContain(`\r\x1b[2K\r${label}${warning}\n`);
      } else {
        expect(run.stderr).toBe(`${label}${warning}\n${label}${warning}\n`);
      }
      if (mode !== "TTY") {
        expect(run.stderr.replaceAll("\x1b[2K", "").replaceAll("\x1b[K", "")).not.toContain("\x1b");
      }

      expect(run.stdout).not.toContain("\x1b");
      const report = JSON.parse(run.stdout);
      expect(report.run.completedMeasuredTrials).toBe(1);
      expect(report.trials[0]).toMatchObject({
        status: "unavailable",
        error: "model-b does not advertise ultrafast.",
      });
      expect(report.trials.at(-1)).toMatchObject({
        status: "completed",
        requestedSpeed: "standard",
      });
    });
  },
);

test("prints red trial and retention failures after clearing the JSON progress line", async () => {
  await withRunnerFixture({ failThread: 1, retentionError: true }, async ({ options }) => {
    const preload = await withStderrTtyPreload(options.cwd);
    const run = await startCliBenchmark(
      options,
      ["--json", "--session-retention", "archive"],
      preload,
    ).completion;
    expect(run.exitCode).toBe(1);
    expect(run.stderr).toContain(
      "\r\x1b[2K\r\x1b[31mfailed\x1b[39m (inherited model/inherited speed): fixture inference failed\n",
    );
    expect(run.stderr).toContain("Session retention \x1b[31mfailed\x1b[39m (thread-2):");
    const report = JSON.parse(run.stdout);
    expect(report.trials.at(-1)).toMatchObject({
      status: "completed",
      sessionRetention: { status: "failed" },
    });
  });
});

test("uses terminal color only when stdout is a TTY and colors are enabled", async () => {
  await withRunnerFixture({}, async ({ options }) => {
    const preload = join(options.cwd, "stdout-tty.mjs");
    await writeFile(preload, 'Object.defineProperty(process.stdout, "isTTY", { value: true });');
    const styled = await startCliBenchmark(options, [], preload).completion;
    const disabled = await startCliBenchmark(options, ["--no-color"], preload).completion;
    const environment = await startCliBenchmark(
      {
        ...options,
        env: { ...options.env, NO_COLOR: "" },
      },
      [],
      preload,
    ).completion;
    for (const run of [styled, disabled, environment]) expect(run.ok).toBe(true);
    expect(styled.stdout).not.toContain("Reported token usage");
    expect(styled.stdout).toContain("\u001b[1m");
    expect(disabled.stdout).not.toContain("\u001b");
    expect(environment.stdout).not.toContain("\u001b");
    expect(styled.stderr).toBe(startup);
  });
});
