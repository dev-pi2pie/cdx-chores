import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

test("Node Rex reader binds the block, exchanges a ticket and releases both channels", async () => {
  const fixture = fileURLToPath(new URL("../fixtures/rex-protocol.mjs", import.meta.url));
  const proc = Bun.spawn(["node", fixture], { stdout: "ignore", stderr: "pipe", timeout: 10000 });
  const errors = await new Response(proc.stderr).text();
  expect(await proc.exited, errors).toBe(0);
}, 12000);
