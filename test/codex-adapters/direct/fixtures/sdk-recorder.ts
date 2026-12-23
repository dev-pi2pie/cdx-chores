import { accessSync, constants, lstatSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { withTempFixtureDir } from "../../../helpers/cli-test-utils";

export const sdkRecorderPreload = fileURLToPath(
  new URL("./sdk-recorder-preload.mjs", import.meta.url),
);

export interface SdkRecorder {
  cwd: string;
  executable: string;
  env(explicitPath?: string): NodeJS.ProcessEnv;
  readArgs(): string[][];
  readTimeouts(): Array<number | null>;
}

export function withSdkRecorder<T>(
  run: (recorder: SdkRecorder) => Promise<T> | T,
  response?: string,
): Promise<T> {
  return withTempFixtureDir("codex-execution-transport", async (root) => {
    const cwd = join(root, "project");
    const home = join(root, "home");
    const codexHome = join(home, ".codex");
    const executable = join(root, "codex-recorder.cjs");
    const trace = join(root, "arguments.jsonl");
    function calls(): Array<{ args: string[]; timeoutMs: number | null }> {
      return readFileSync(trace, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    }
    await mkdir(cwd);
    await mkdir(codexHome, { recursive: true });
    // Satisfy the helper's session-presence check without supplying credentials.
    await writeFile(join(codexHome, "auth.json"), "{}");
    await writeFile(trace, "");
    const source = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] !== "exec") process.exit(1);
if (args[1] === "--help") process.exit(0);
const timeoutMs = JSON.parse(process.env.FIXTURE_SDK_TIMEOUT);
require("node:fs").appendFileSync(${JSON.stringify(trace)}, JSON.stringify({args, timeoutMs}) + "\\n");
process.stdin.resume();
process.stdin.on("end", () => {
  console.log(JSON.stringify({ type: "thread.started", thread_id: "fixture-thread" }));
  console.log(JSON.stringify({ type: "item.completed", item: {
    id: "synthetic", type: "agent_message", text: ${JSON.stringify(response)} ?? JSON.stringify(args)
  }}));
  console.log(JSON.stringify({ type: "turn.completed", usage: {
    input_tokens: 0, cached_input_tokens: 0, output_tokens: 0
  }}));
});
`;
    await writeFile(executable, source, { mode: 0o755 });
    return run({
      cwd,
      executable,
      env(explicitPath) {
        // An explicit override must win even if the environment points at a missing file.
        const environmentPath = explicitPath === undefined ? executable : join(root, "missing");
        const selected = explicitPath ?? environmentPath;
        if (
          selected !== executable ||
          !lstatSync(selected).isFile() ||
          readFileSync(selected, "utf8") !== source
        ) {
          throw new Error("Expected the synthetic SDK recorder.");
        }
        accessSync(selected, constants.X_OK);
        return {
          PATH: process.env.PATH,
          HOME: home,
          USERPROFILE: home,
          CODEX_HOME: codexHome,
          CDX_CHORES_CODEX_PATH: environmentPath,
        };
      },
      readArgs: () => calls().map((call) => call.args),
      readTimeouts: () => calls().map((call) => call.timeoutMs),
    });
  });
}
