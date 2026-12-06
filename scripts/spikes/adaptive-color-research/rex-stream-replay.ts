// Replay Rex stream messages with Bun. No Rex server is required.
import assert from "node:assert/strict";
import { rexBlockEndpoint } from "../../../src/cli/terminal-theme/rex/endpoint";
import { RexInitialTheme } from "../../../src/cli/terminal-theme/rex/stream";

const block = "block:00000000-1111-2222-3333-444444444444";

const local = { REX_BLOCK: block, REX_SERVER: "unix:///test%20dir/rex.sock" };

function localEndpoint() {
  assert.deepEqual(rexBlockEndpoint(local, "linux"), { block, path: "/test dir/rex.sock" });
  assert.deepEqual(
    rexBlockEndpoint({ ...local, REX_SERVER: "npipe:////./pipe/rex-test" }, "win32"),
    {
      block,
      path: String.raw`\\.\pipe\rex-test`,
    },
  );
  for (const env of [
    { ...local, REX_SERVER: "tcp://server:9000" },
    { ...local, REX_SERVER: "unix://server/sock" },
    { ...local, REX_SERVER: "unix:///%" },
    { ...local, REX_BLOCK: "focused" },
    { ...local, TMUX: "outer" },
  ])
    assert.equal(rexBlockEndpoint(env, "darwin"), undefined);
  assert.equal(
    rexBlockEndpoint({ ...local, REX_SERVER: String.raw`\\host\pipe\rex-test` }, "win32"),
    undefined,
  );
}

function initial() {
  const buf = Buffer.alloc(32);
  buf[0] = 0x81;
  buf.writeBigUInt64LE(73n, 24);
  return new RexInitialTheme(buf);
}

function record(nonce: number, message: object) {
  return "\x1b_rex1;" + nonce + ";" + JSON.stringify(message) + "\x1b\\";
}

function fragmentedScheme() {
  const parser = initial();
  const bytes = Buffer.from(
    record(73, { type: "theme", scheme: "dark" }) +
      record(73, { type: "resize" }) +
      record(37, { type: "theme", scheme: "dark" }) +
      record(73, { type: "future" }) +
      record(73, { type: "theme", scheme: "light", background: "#000000" }),
  );
  for (let i = 0; i < bytes.length - 1; i++)
    assert.equal(parser.push(bytes.subarray(i, i + 1)), undefined);
  assert.equal(parser.push(bytes.subarray(-1)), "light");
}

function missingScheme() {
  for (const fields of [{}, { background: "#ffffff" }, { scheme: "automatic" }]) {
    const parser = initial();
    assert.equal(
      parser.push(
        Buffer.from(record(73, { type: "resize" }) + record(73, { type: "theme", ...fields })),
      ),
      null,
    );
  }
}

function malformedRecord() {
  assert.throws(() => new RexInitialTheme(Buffer.alloc(32)));
  const parser = initial();
  assert.throws(() => parser.push(Buffer.from("\x1b_rex1;73;" + "x".repeat(65536))));
}

localEndpoint();
fragmentedScheme();
missingScheme();
malformedRecord();
console.log("Rex transport and stream replay passed.");
