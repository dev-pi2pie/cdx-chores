import { spawn } from "node:child_process";
import { startCodexReadOnlyThread } from "../../../src/adapters/codex/shared";
import { discoverCodexInfo } from "../../../src/adapters/codex/discovery";

if (!Reflect.has(spawn, "codexFixtureGuard"))
  throw new Error("Missing synthetic Codex launch guard.");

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
