import { spawn } from "node:child_process";
import { createHarnessRunnerContext } from "../../interactive-harness/context";
import { installPromptMocks } from "../../interactive-harness/prompt-mocks";
import { installPathPromptMocks } from "../../interactive-harness/path-prompt-mocks";

if (!Reflect.has(spawn, "sdkRecorderGuard"))
  throw new Error("Missing synthetic Codex launch guard.");

// Exercise actual Interactive startup and SDK drafting with scripted prompt responses.
const context = createHarnessRunnerContext({
  mode: "run",
  selectQueue: ["data", "data:query", "Codex Assistant", "cancel"],
  requiredPathQueue: ["rows.csv"],
  confirmQueue: [true, false, false, false],
  inputQueue: ["count the rows", "10"],
});
installPromptMocks(context);
installPathPromptMocks(context);
Object.defineProperty(process.stdin, "isTTY", { value: true });
const { runCli } = await import("../../../../src/command");
await runCli(process.argv);
