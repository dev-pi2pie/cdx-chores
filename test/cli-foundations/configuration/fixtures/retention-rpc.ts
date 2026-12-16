import { mock } from "bun:test";
import * as server from "../../../../src/adapters/codex/app-server";

// Keep real thread ownership and release logic, recording the RPC instead of starting a server.
mock.module("../../../../src/adapters/codex/app-server", () => ({
  ...server,
  CodexAppServer: class {
    async initialize() {}
    async request(method: string, params: { threadId: string }) {
      process.stderr.write(`fixture RPC ${method} ${params.threadId}\n`);
    }
    async close() {}
  },
}));
