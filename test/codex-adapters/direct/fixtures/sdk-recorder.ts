import { accessSync, constants, lstatSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { withTempFixtureDir } from "../../../helpers/cli-test-utils";

export interface SdkRecorder {
  cwd: string;
  executable: string;
  env(explicitPath?: string): NodeJS.ProcessEnv;
  readArgs(): string[][];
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
    await mkdir(cwd);
    await mkdir(codexHome, { recursive: true });
    // Satisfy the helper's session-presence check without supplying credentials.
    await writeFile(join(codexHome, "auth.json"), "{}");
    await writeFile(trace, "");
    const source = `#!/usr/bin/env node
const args = process.argv.slice(2);
require("node:fs").appendFileSync(${JSON.stringify(trace)}, JSON.stringify(args) + "\\n");
if (args[0] !== "exec") process.exit(1);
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
          CODEX_HOME: codexHome,
          CDX_CHORES_CODEX_PATH: environmentPath,
        };
      },
      readArgs() {
        return readFileSync(trace, "utf8")
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line));
      },
    });
  });
}
