import { spawn } from "node:child_process";
import { join } from "node:path";
import { startCodexReadOnlyThread } from "../../../src/adapters/codex/shared";
import { discoverCodexInfo } from "../../../src/adapters/codex/discovery";

if (!Reflect.has(spawn, "codexFixtureGuard"))
  throw new Error("Missing synthetic Codex launch guard.");

// Simulate an adapter selecting a different path after preload validated the original.
if (process.argv[2] === "--mismatch")
  process.env.CDX_CHORES_CODEX_PATH = join(process.cwd(), "unexpected.mjs");
const before = { ...process.env };
const thread = await startCodexReadOnlyThread(process.cwd());
const turn = await thread.run("synthetic environment check");
const discovery = await discoverCodexInfo({ cwd: process.cwd(), view: "providers" });
process.stdout.write(
  JSON.stringify({
    sdk: JSON.parse(turn.finalResponse),
    discovery: discovery.config.captured,
    unchanged: JSON.stringify(before) === JSON.stringify(process.env),
  }),
);
