import { expect, test } from "bun:test";

import { createInteractiveAnalyzerStatus } from "../../../src/cli/interactive/analyzer-status";
import { startWaitingIndicator } from "../../../src/cli/tui/waiting-indicator";
import { createCapturedRuntime } from "../../helpers/cli-test-utils";

function createTerminalStatus() {
  const { runtime, stdout } = createCapturedRuntime({ colorEnabled: false });
  Object.assign(stdout, { isTTY: true, columns: 80 });
  let pending: { callback: () => void; delayMs: number } | undefined;
  let scheduledCount = 0;
  const status = createInteractiveAnalyzerStatus(runtime, {
    startIndicator: (stream, label, options) =>
      startWaitingIndicator(stream, label, {
        ...options,
        env: {},
        schedule(callback, delayMs) {
          expect(pending).toBeUndefined();
          scheduledCount++;
          pending = { callback, delayMs };
          return () => {
            pending = undefined;
          };
        },
      }),
  });
  return {
    status,
    stdout,
    scheduledCount: () => scheduledCount,
    pendingDelay: () => pending?.delayMs,
    fireTimer() {
      if (!pending) throw new Error("Expected a pending analyzer timer.");
      const { callback } = pending;
      pending = undefined;
      callback();
    },
  };
}

test.each([true, false])(
  "preserves the redirected logging policy (%s)",
  async (logWhenRedirected) => {
    const { runtime, stdout } = createCapturedRuntime();
    const status = createInteractiveAnalyzerStatus(runtime, { logWhenRedirected });
    status.start("Sampling filenames for cleanup analysis...");
    status.update("Grouping filename patterns for cleanup analysis...");
    const result = await status.wait(
      "Waiting for Codex cleanup suggestions...",
      async () => "done",
    );
    status.stop();

    expect(result).toBe("done");
    const logs = [
      "Sampling filenames for cleanup analysis...\n",
      "Grouping filename patterns for cleanup analysis...\n",
      "Waiting for Codex cleanup suggestions...\n",
    ].join("");
    expect(stdout.text).toBe(logWhenRedirected ? logs : "");
  },
);

test("preparation alone can finish without scheduling a wait or clearing twice", () => {
  const { status, stdout, scheduledCount } = createTerminalStatus();
  status.stop();
  expect(stdout.text).toBe("");
  status.start("Sampling filenames for cleanup analysis...");
  status.update("Grouping filename patterns for cleanup analysis...");
  status.stop();
  const stopped = stdout.text;
  status.stop();

  expect(stdout.text).toBe(stopped);
  expect(stopped).toBe(
    " Codex Thinking... sampling \r\x1b[2K\r Codex Thinking... grouping \r\x1b[2K\r",
  );
  expect(scheduledCount()).toBe(0);
  expect(stdout.listenerCount("resize")).toBe(0);
});

test("clears preparation at helper entry and cancels a fast wait before writing a frame", async () => {
  const { status, stdout, pendingDelay, scheduledCount } = createTerminalStatus();
  status.start("Inspecting shaped source");

  let outputAtRequest = "";
  await status.wait("Waiting for Codex header suggestions", async () => {
    outputAtRequest = stdout.text;
    expect(pendingDelay()).toBe(250);
    return { mappings: [] };
  });
  status.stop();

  expect(outputAtRequest).toBe(" Codex Thinking... Inspecting shaped source \r\x1b[2K\r");
  expect(stdout.text).toBe(outputAtRequest);
  expect(scheduledCount()).toBe(1);
  expect(pendingDelay()).toBeUndefined();
  expect(stdout.listenerCount("resize")).toBe(0);
});

test("clears the visible wait and cancels its next frame before a request error reaches the caller", async () => {
  const { status, stdout, pendingDelay, fireTimer } = createTerminalStatus();
  const request = Promise.withResolvers<void>();
  const wait = status.wait("Waiting for Codex stack recommendations", () => request.promise);
  expect(pendingDelay()).toBe(250);
  expect(stdout.text).toBe("");
  fireTimer();
  expect(stdout.text).toBe("⠋ Waiting for Codex stack recommendations");
  expect(pendingDelay()).toBe(100);

  const failure = new Error("synthetic failure");
  request.reject(failure);
  await expect(wait).rejects.toBe(failure);
  expect(stdout.text).toBe("⠋ Waiting for Codex stack recommendations\r\x1b[2K\r");
  expect(pendingDelay()).toBeUndefined();
  expect(stdout.listenerCount("resize")).toBe(0);
});
