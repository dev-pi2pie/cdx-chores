import { expect, test } from "bun:test";
import { chmod, readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import {
  callerCancellationSignals,
  checkShutdownAtExit,
  readSpawnedLeader,
  signalCallerGroup,
  watchCallerExit,
  withShutdownFixture,
} from "./fixtures/shutdown";
import { buildNodeCaller, withRunnerFixture, type RunnerFixture } from "./fixtures/runner";

const probe = join(import.meta.dir, "fixtures", "sdk-retention-synthetic.ts");

test.each([
  { scenario: "rpc-error", result: "fixture-answer", cancelled: false },
  { scenario: "work-error", result: "Original helper error.", cancelled: false },
  { scenario: "cancelled", result: /abort/i, cancelled: true },
  { scenario: "archive-close-error", result: "fixture-answer", cancelled: false },
  { scenario: "delete-close-error", result: "Original helper error.", cancelled: false },
  { scenario: "default-keep", result: "fixture-answer", cancelled: false },
] as const)(
  "SDK retention preserves helper outcome when $scenario occurs",
  async ({ scenario, result, cancelled }) => {
    const keep = scenario === "default-keep";
    const trackGroup = process.platform !== "win32";
    let stopped = true;
    const exercise = async ({ start, home, options }: RunnerFixture) => {
      const { cwd, env } = options;
      const driverPath = await buildNodeCaller(probe, cwd);
      const executable = join(cwd, "selected-codex.mjs");
      await Bun.write(
        executable,
        Bun.file(join(import.meta.dir, "fixtures", "sdk-retention-executable.mjs")),
      );
      await chmod(executable, 0o755);
      const events = join(home, "retention-events.jsonl");
      const closeFailure = scenario.endsWith("-close-error");
      const mode = scenario === "delete-close-error" ? "delete" : "archive";
      const caller = start({
        cwd,
        executable: "node",
        args: [
          ...(trackGroup || closeFailure
            ? [
                "--import",
                pathToFileURL(join(import.meta.dir, "fixtures/shutdown-signal.mjs")).href,
              ]
            : []),
          driverPath,
          scenario,
          executable,
        ],
        env: {
          ...env,
          CDX_CHORES_CODEX_PATH: join(cwd, "other-codex"),
          // Observe the explicit SDK override even though the environment selects a different path.
          FIXTURE_SECOND_HOME: trackGroup ? home : undefined,
          FIXTURE_SECOND_EXECUTABLE: trackGroup ? executable : undefined,
          FIXTURE_ALLOW_NO_APP_SERVER: keep || cancelled ? "1" : undefined,
          CDX_RETENTION_EVENTS: events,
          CDX_RETENTION_CANCEL: cancelled ? "1" : "0",
          FIXTURE_ESCALATION: closeFailure ? "fail-term" : undefined,
          CODEX_HOME: home,
        },
        timeoutMs: 7_500,
        graceMs: 1_000,
        cleanupMs: 3_000,
      });
      stopped = false;
      const processResult = await caller.completion;
      stopped = processResult.stopped;
      expect(processResult.ok, processResult.stderr).toBe(true);
      if (typeof result === "string") expect(processResult.stdout.trim()).toBe(result);
      else expect(processResult.stdout).toMatch(result);
      const timeline = (await readFile(events, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { event: string; home: string; cwd: string });
      expect(timeline.map((entry) => entry.event)).toEqual(
        cancelled
          ? ["exec-started"]
          : keep
            ? ["exec-started", "exec-exited"]
            : [
                "exec-started",
                "exec-exited",
                "app-server-started",
                `thread/${mode}:owned-fixture-thread`,
              ],
      );
      expect(timeline.every((entry) => entry.home === home && entry.cwd === cwd)).toBe(true);
      if (trackGroup && (keep || cancelled)) {
        expect(await readFile(join(home, "app-server-spawn"), "utf8")).toBe("not-attempted\n");
      }
      if (keep) {
        expect(processResult.stderr).toBe("");
        return;
      }
      expect(processResult.stderr).toContain("owned-fixture-thread");
      expect(processResult.stderr).toContain(
        cancelled
          ? "skipped"
          : closeFailure
            ? "Fixture failed app-server SIGTERM."
            : "Fixture binary does not support retention",
      );
      if (closeFailure) {
        expect(processResult.stderr).toContain(`Codex session ${mode} failed`);
        const leader = Number(await readFile(join(home, "leader.pid"), "utf8"));
        const signals = (await readFile(join(home, "signals.jsonl"), "utf8"))
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line));
        expect(signals).toMatchObject([
          { pid: process.platform === "win32" ? leader : -leader, signal: "SIGTERM" },
        ]);
        if (trackGroup) expect(await readSpawnedLeader(home)).toBe(leader);
        else
          await expect(readFile(join(home, "app-server-spawn"))).rejects.toMatchObject({
            code: "ENOENT",
          });
      }
    };
    if (trackGroup) await withShutdownFixture({}, exercise);
    else await withRunnerFixture({}, exercise, () => stopped);
  },
  15_000,
);

test
  .skipIf(process.platform === "win32")
  .each([
    { escalation: "allowed", signal: null, output: "fixture-answer", exitCode: 0 },
    { escalation: "denied", signal: null, output: "fixture-answer", exitCode: 0 },
    { escalation: "denied", signal: null, output: "Original helper error.", exitCode: 0 },
    { escalation: "undelivered", signal: null, output: "fixture-answer", exitCode: 0 },
    { escalation: "undelivered", signal: null, output: "Original helper error.", exitCode: 0 },
    ...callerCancellationSignals.flatMap((signal) => [
      { escalation: "allowed", signal, output: null, exitCode: null } as const,
      { escalation: "allowed", signal, output: "fixture-answer", exitCode: 42 } as const,
    ]),
  ] as const)(
  "SDK retention verifies its worker with $escalation escalation, signal $signal, outcome $output",
  async ({ escalation, signal, output, exitCode }) => {
    await withShutdownFixture({}, async ({ home, options, start }) => {
      const driverPath = await buildNodeCaller(probe, options.cwd);
      const executable = options.env?.CDX_CHORES_CODEX_PATH;
      if (!executable) throw new Error("Missing fixture executable.");
      await Bun.write(
        executable,
        Bun.file(join(import.meta.dir, "fixtures/sdk-retention-executable.mjs")),
      );
      const events = join(home, "retention-events.jsonl");
      const mode = output === "Original helper error." ? "delete" : "archive";
      const callerHandlesSignal = signal !== null && exitCode !== null;
      const scenario = mode === "delete" ? "delete-close-error" : "archive-worker";
      const caller = start({
        executable: "node",
        args: [
          "--import",
          pathToFileURL(join(import.meta.dir, "fixtures/shutdown-signal.mjs")).href,
          driverPath,
          scenario,
          executable,
        ],
        cwd: options.cwd,
        env: {
          ...options.env,
          CDX_RETENTION_EVENTS: events,
          CDX_RETENTION_WORKER: "1",
          CDX_RETENTION_RPC: signal ? "stall" : "success",
          FIXTURE_ESCALATION: escalation,
          FIXTURE_CALLER_SIGNAL: callerHandlesSignal ? signal : undefined,
        },
        timeoutMs: 7_500,
        graceMs: 600,
        cleanupMs: 1_500,
      });
      const callerExit = watchCallerExit(caller);
      let cancellationAt: number | undefined;
      if (signal) {
        const deadline = performance.now() + 3_000;
        while (
          !(await Bun.file(events).exists()) ||
          !(await Bun.file(events).text()).includes("thread/archive:")
        ) {
          if (performance.now() >= deadline)
            throw new Error("Retention request did not reach the fixture.");
          await delay(20);
        }
        cancellationAt = signalCallerGroup(caller, signal);
      }
      const result = await caller.completion;
      await checkShutdownAtExit(home, callerExit(), escalation, cancellationAt);
      expect(result.stopped).toBe(true);
      expect(result.issues).toEqual([]);
      if (signal) expect(result.reason).toBe("exit-failed");
      expect(result.signal).toBe(callerHandlesSignal ? null : signal);
      expect(result.exitCode, result.stderr).toBe(exitCode);
      const timeline = (await readFile(events, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line).event);
      expect(timeline).toEqual([
        "exec-started",
        "exec-exited",
        "app-server-started",
        `thread/${mode}:owned-fixture-thread`,
      ]);
      if (output !== null) expect(result.stdout.trim()).toBe(output);
      if (escalation === "denied" || escalation === "undelivered") {
        expect(result.stderr).toContain(`Codex session ${mode} failed`);
        expect(result.stderr).toContain(
          escalation === "denied" ? "Fixture denied app-server SIGKILL." : "shutdown deadline",
        );
      } else if (callerHandlesSignal) {
        expect(result.stderr).toContain("Codex session archive failed");
        expect(result.stderr).toContain("Codex app-server was closed.");
      } else if (!signal) {
        expect(result.stderr).toBe("");
      }
    });
  },
  12_000,
);
