import { expect, test } from "bun:test";

import { createInteractiveAnalyzerStatus } from "../../../src/cli/interactive/analyzer-status";
import { createCapturedRuntime, withAnsiTerminal } from "../../helpers/cli-test-utils";

test("hands the TTY from preparation to Braille waiting and back to the caller", () =>
  withAnsiTerminal(async () => {
    const { runtime, stdout } = createCapturedRuntime({ colorEnabled: false });
    Object.assign(stdout, { isTTY: true, columns: 80 });
    const status = createInteractiveAnalyzerStatus(runtime);
    status.start("Sampling filenames for cleanup analysis...");
    const result = await status.wait("Waiting for Codex cleanup suggestions...", async () => {
      await Bun.sleep(420);
      return "Codex cleanup suggestion";
    });
    stdout.write(result);

    expect(stdout.text).toContain(
      " Codex Thinking... sampling \r\x1b[2K\r⠋ Waiting for Codex cleanup suggestions...",
    );
    expect(stdout.text.endsWith("\r\x1b[2K\rCodex cleanup suggestion")).toBe(true);
    expect(stdout.listenerCount("resize")).toBe(0);
  }));
