import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import { readRexBlockScheme } from "../../../src/cli/terminal-theme/rex/transport.ts";

const block = "block:" + randomUUID();
const session = "session:" + randomUUID();
const ticket = Buffer.alloc(16, 3);
const dir = process.platform === "win32" ? undefined : await mkdtemp("/tmp/rex-test-");
const path = dir ? join(dir, "s") : "\\\\.\\pipe\\rex-test-" + randomUUID();
const server = createServer();
const ws = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) =>
  ws.handleUpgrade(req, socket, head, (client) => ws.emit("connection", client, req)),
);

let scenario;
const methods = [];
const closes = [];
ws.on("connection", (socket, req) => {
  closes.push(once(socket, "close", { signal: AbortSignal.timeout(5000) }));
  if (req.url === "/api/control") {
    assert.equal(socket.protocol, "rex.control.v1");
    socket.on("message", (frame) => {
      const msg = JSON.parse(frame);
      if (msg.type === "hello") {
        socket.send(JSON.stringify({ type: "welcome", api_revision: 31 }));
        return;
      }
      methods.push(msg.method);
      let payload;
      switch (msg.method) {
        case "target.resolve":
          assert.deepEqual(msg.payload.queries, [block]);
          payload = {
            results: [
              {
                status: "resolved",
                target: {
                  block_id: scenario === "wrong block" ? "other" : block,
                  session_id: session,
                },
              },
            ],
          };
          break;
        case "session.attach":
          assert.equal(msg.payload.session_id, session);
          payload = {};
          break;
        case "com.superlogical.terminal.process":
          assert.equal(msg.payload.block_id, block);
          payload = { child: { pid: scenario === "wrong process" ? 2 : process.pid } };
          break;
        case "data.connect":
          assert.deepEqual(msg.payload, {
            block_id: block,
            session_id: session,
            data_ref_id: "terminal",
            subprotocol: "rex.data.terminal.v1",
          });
          payload = { ticket: ticket.toString("base64url") };
          break;
        default:
          throw Error("Unexpected Rex method " + msg.method);
      }
      socket.send(JSON.stringify({ type: "event", seq: 1 }));
      socket.send(JSON.stringify({ type: "response", id: msg.id, payload }));
    });
  } else {
    assert.equal(req.url, "/api/data");
    assert.equal(socket.protocol, "rex.data.terminal.v1");
    socket.once("message", (hello, binary) => {
      assert(binary);
      assert.deepEqual(hello, Buffer.concat([Buffer.from([1]), ticket]));
      const welcome = Buffer.alloc(32);
      welcome[0] = 0x81;
      welcome.writeBigUInt64LE(17n, 24);
      if (scenario === "malformed welcome") {
        socket.send(Buffer.from([0x82]));
        return;
      }
      socket.send(welcome);
      if (scenario === "cancel") {
        controller.abort();
        return;
      }
      if (scenario === "timeout") return;
      socket.send(Buffer.from('\x1b_rex1;17;{"type":"resize"}\x1b\\'));
      socket.send(Buffer.from('\x1b_rex1;17;{"type":"theme","scheme":"dark"}\x1b\\'));
    });
  }
});
let controller;
try {
  server.listen(path);
  await once(server, "listening");
  for (scenario of [
    "success",
    "wrong block",
    "wrong process",
    "malformed welcome",
    "timeout",
    "cancel",
  ]) {
    methods.length = 0;
    closes.length = 0;
    controller = new AbortController();
    const deadline = AbortSignal.timeout(scenario === "timeout" ? 200 : 3000);
    const signal = AbortSignal.any([deadline, controller.signal]);
    const reading = readRexBlockScheme(
      { path, block },
      signal,
      async (p) => p.child?.pid === process.pid,
    );
    if (scenario === "success") assert.equal(await reading, "dark");
    else if (scenario.startsWith("wrong")) {
      assert.equal(await reading, undefined);
      assert(!methods.includes("data.connect"));
    } else {
      await assert.rejects(reading);
      if (scenario === "timeout") assert(deadline.aborted);
      if (scenario === "cancel") assert(controller.signal.aborted);
    }
    await Promise.all(closes);
    assert.equal(ws.clients.size, 0);
  }
  console.log("Rex block identity, protocol, cancellation and channel cleanup passed.");
} finally {
  for (const client of ws.clients) client.terminate();
  ws.close();
  await new Promise((resolve) => server.close(resolve));
  if (dir) await rm(dir, { recursive: true, force: true });
}
