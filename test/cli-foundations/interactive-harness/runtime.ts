import { CaptureStream } from "../../helpers/cli-test-utils";

class TerminalCaptureStream extends CaptureStream {
  public columns?: number;
  public isTTY?: boolean;
}

export function createHarnessRuntime(
  options: {
    nowIsoString?: string;
    stderrIsTTY?: boolean;
    stdoutColumns?: number;
    stdoutIsTTY?: boolean;
  } = {},
) {
  const stdout = new TerminalCaptureStream();
  const stderr = new TerminalCaptureStream();
  stdout.columns = options.stdoutColumns;
  stdout.isTTY = options.stdoutIsTTY;
  stderr.isTTY = options.stderrIsTTY;
  const runtime = {
    cwd: process.cwd(),
    colorEnabled: true,
    now: () => new Date(options.nowIsoString ?? "2026-02-25T00:00:00.000Z"),
    platform: process.platform,
    stdout,
    stderr,
    stdin: process.stdin,
    displayPathStyle: "relative" as const,
  };

  return { runtime, stdout, stderr };
}
