import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";

import { backgroundQuery } from "./fixture.mjs";

// Only the synthetic frames supplied by the driver are valid in this experiment.
export const query = backgroundQuery + "\x1b[c";
export const white = "\x1b]11;rgb:ffff/ffff/ffff\x1b\\";
export const black = "\x1b]11;rgb:0000/0000/0000\x1b\\";
export const da1 = "\x1b[?1;2c";

function probe(control) {
  const input = process.stdin;
  assert(input.isTTY && process.stderr.isTTY);
  assert.equal(fstatSync(0).rdev, fstatSync(2).rdev);
  // Inspect the Node probe's process group using its inherited input descriptor.
  execFileSync(
    "python3",
    [
      "-c",
      "import os, sys; sys.exit(os.getpgid(int(sys.argv[1])) != os.tcgetpgrp(0))",
      String(process.pid),
    ],
    { stdio: [0, "ignore", 2] },
  );
  input.setRawMode(true);
  if (control) {
    // One blocking read through a separate descriptor leaves the next byte in the kernel queue.
    const fd = openSync("/dev/tty", "r");
    try {
      process.stderr.write("control-ready\n");
      const marker = Buffer.alloc(1);
      assert.equal(readSync(fd, marker), 1);
      assert.equal(marker.toString(), "!");
    } finally {
      closeSync(fd);
      input.setRawMode(false);
    }
    return;
  }

  let wire = "";
  const deadline = setTimeout(() => finish("timeout"), 1000);
  function finish(outcome) {
    clearTimeout(deadline);
    input.pause();
    input.off("data", receive);
    const keys = wire.replace(white, "").replace(black, "").replace(da1, "").replace("\x03", "");
    if (keys.length) {
      const bytes = Buffer.from(keys, "latin1");
      input.unshift(bytes);
      assert.deepEqual(input.read(bytes.length), bytes);
      input.unshift(bytes);
      assert.equal(input.readableLength, bytes.length);
    }
    input.setRawMode(false);
    const replies = outcome === "da1" ? wire.slice(0, wire.indexOf(da1)) : "";
    const theme = replies.includes(white) ? "light" : replies.includes(black) ? "dark" : "unknown";
    console.log(JSON.stringify({ outcome, theme, wire, keys }));
    if (outcome === "interrupt") process.exitCode = 130;
  }
  function receive(chunk) {
    wire += chunk.toString("latin1");
    if (wire.includes("\x03")) finish("interrupt");
    else if (wire.includes(da1)) finish("da1");
    else process.stderr.write("received=" + wire.length + ";\n");
  }
  input.on("data", receive);
  process.stderr.write("probe-request:" + query);
}

async function readAfterExit(label) {
  const input = process.stdin;
  input.setRawMode(true);
  let received = "";
  process.stderr.write(label + "-ready\n");
  await new Promise((resolve) => {
    function collect(chunk) {
      received += chunk.toString("latin1");
      if (!received.endsWith("\x00")) return;
      input.pause();
      input.off("data", collect);
      resolve();
    }
    input.on("data", collect);
  });
  input.setRawMode(false);
  console.log(label + "=" + Buffer.from(received.slice(0, -1), "latin1").toString("hex") + ";");
}

async function session(kind) {
  const ttyMode = () => execFileSync("stty", ["-g"], { stdio: [0, "pipe", 2], encoding: "utf8" });
  const original = ttyMode();
  // This process remains on the same slave while its probe exits and the next reader starts.
  if (kind === "competing" || kind === "previous") process.stderr.write(query);
  const role = kind === "control" ? "control" : "probe";
  const result = spawnSync(process.execPath, [process.argv[1], role], {
    stdio: [0, "pipe", 2],
    encoding: "utf8",
    timeout: 3500,
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  assert.equal(result.status, kind === "interrupt" ? 130 : 0);
  const afterProbe = ttyMode();
  if (kind !== "control") console.log("report=" + result.stdout.trim());
  if (kind === "competing") await readAfterExit("earlier");
  execFileSync(process.execPath, [process.argv[1], "reader"], { stdio: "inherit", timeout: 3500 });
  console.log("modes=" + JSON.stringify([original.trim(), afterProbe.trim(), ttyMode().trim()]));
  console.log("trial-complete");
}

if (import.meta.main) {
  const [, , role, kind] = process.argv;
  if (role === "session") await session(kind);
  else if (role === "probe" || role === "control") probe(role === "control");
  else if (role === "reader") await readAfterExit("next");
}
