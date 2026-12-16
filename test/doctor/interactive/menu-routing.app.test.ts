import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";

import { runInteractiveMode } from "../../../src/cli/interactive";
import { selectInteractiveDoctorOutput } from "../../../src/cli/interactive/doctor";
import type { CliRuntime } from "../../../src/cli/types";

class FakePromptReadStream extends EventEmitter {
  isTTY = true;
}

class FakePromptWriteStream {
  isTTY = true;
  writes: string[] = [];

  write(chunk: string | Uint8Array): boolean {
    this.writes.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
    return true;
  }
}

function createRuntime(): {
  runtime: CliRuntime;
  stdin: FakePromptReadStream;
  stdout: FakePromptWriteStream;
} {
  const stdin = new FakePromptReadStream();
  const stdout = new FakePromptWriteStream();
  const stderr = new FakePromptWriteStream();

  return {
    runtime: {
      cwd: process.cwd(),
      colorEnabled: false,
      now: () => new Date("2026-04-08T00:00:00.000Z"),
      platform: process.platform,
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      stderr: stderr as unknown as NodeJS.WritableStream,
      displayPathStyle: "relative",
    },
    stdin,
    stdout,
  };
}

describe("doctor interactive menu routing", () => {
  test("runInteractiveMode passes runtime streams into the doctor output selector", async () => {
    const { runtime, stdin, stdout } = createRuntime();
    const selectCalls: Parameters<typeof selectInteractiveDoctorOutput>[0][] = [];
    const callOrder: string[] = [];

    await runInteractiveMode(runtime, {
      selectInteractiveActionImpl: async () => "doctor",
      selectInteractiveDoctorOutputImpl: async (options) => {
        callOrder.push("select");
        selectCalls.push(options);
        return "summary";
      },
      actionDoctorImpl: async () => {
        callOrder.push("action");
      },
    });

    expect(selectCalls).toEqual([
      {
        input: stdin as unknown as NodeJS.ReadStream,
        output: stdout as unknown as NodeJS.WritableStream,
        presentation: runtime,
      },
    ]);
    expect(callOrder).toEqual(["select", "action"]);
  });

  test.each([true, false])(
    "the rendered Doctor chooser follows colorEnabled=%s",
    async (colorEnabled) => {
      const input = Object.assign(new PassThrough(), {
        isTTY: true,
        setRawMode() {
          return this;
        },
      });
      const output = Object.assign(new PassThrough(), { isTTY: true, columns: 100 });
      let rendered = "";
      output.on("data", (chunk) => {
        rendered += chunk.toString();
      });
      const selection = selectInteractiveDoctorOutput({
        input: input as unknown as NodeJS.ReadStream,
        output,
        presentation: { colorEnabled, colorTheme: "dark" },
      });
      await new Promise((resolve) => setImmediate(resolve));
      input.write("\r");
      expect(await selection).toBe("summary");
      expect(rendered).toContain("Choose doctor output");
      expect(rendered).toContain("Summary");
      const styling = new RegExp(String.raw`\u001B\[[0-9;]*m`);
      expect(styling.test(rendered)).toBe(colorEnabled);
    },
  );
});
