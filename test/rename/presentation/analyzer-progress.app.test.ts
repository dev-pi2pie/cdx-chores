import { expect, test } from "bun:test";

import { startAnalyzerProgress } from "../../../src/cli/actions/rename/codex/testing";
import { createCapturedRuntime, withAnsiTerminal } from "../../helpers/cli-test-utils";

const label = "Codex: analyzing 1 file";

test("a fast Rename fallback prints only the plain TTY outcome", () => {
  const { runtime, stdout } = createCapturedRuntime();
  Object.assign(stdout, { isTTY: true });
  const progress = startAnalyzerProgress(runtime, label);

  expect(stdout.text).toBe("");
  progress.stop("fallback");
  progress.stop("done");
  expect(stdout.text).toBe(`${label}... fallback\n`);
  expect(stdout.listenerCount("resize")).toBe(0);
});

test("a pending Rename analysis clears its Braille frame before its outcome", () =>
  withAnsiTerminal(async () => {
    const { runtime, stdout } = createCapturedRuntime();
    Object.assign(stdout, { isTTY: true });
    const progress = startAnalyzerProgress(runtime, label);

    try {
      await Bun.sleep(420);
      expect(stdout.text.startsWith(`⠋ ${label}`)).toBe(true);
    } finally {
      progress.stop("done");
    }

    expect(stdout.text.endsWith(`\r\x1b[2K\r${label}... done\n`)).toBe(true);
    expect(stdout.listenerCount("resize")).toBe(0);
  }));

test("redirected Rename progress keeps its one plain start line", () => {
  const { runtime, stdout } = createCapturedRuntime();
  const progress = startAnalyzerProgress(runtime, label);
  progress.stop("done");
  expect(stdout.text).toBe(`${label}...\n`);
});
