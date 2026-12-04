import assert from "node:assert/strict";

// Fixtures only accept the synthetic bytes emitted by the PTY driver.
export const backgroundQuery = "\x1b]11;?\x07";
export const lightReply = "\x1b]11;rgb:fafa/fafa/fafa\x1b\\";

function runFixture(mode, deadline) {
  assert(process.stdin.isTTY && process.stdout.isTTY, "Expected a pseudo-terminal.");
  assert(["probe", "retain", "successor"].includes(mode), "Unknown fixture mode.");
  const input = process.stdin;
  const previousRaw = input.isRaw;
  let pending = "";
  let decision;
  let resolved = false;

  function close() {
    clearTimeout(decision);
    input.off("data", onData);
    input.setRawMode(previousRaw);
    input.pause();
  }

  function settle(theme) {
    if (resolved) return;
    resolved = true;
    clearTimeout(decision);
    console.log("theme=" + theme);
    if (mode === "probe") close();
  }

  function onData(bytes) {
    pending += bytes.toString("latin1");
    if (mode === "successor") {
      if (pending.length < lightReply.length) return;
      console.log("successor=" + Buffer.from(pending, "latin1").toString("hex"));
      close();
      return;
    }
    if (lightReply.startsWith(pending) && pending.length < lightReply.length) {
      console.log("buffered-osc");
      return;
    }
    if (pending.startsWith(lightReply)) {
      console.log("consumed-osc");
      pending = pending.slice(lightReply.length);
      settle("light");
    }
    if (pending === "q") {
      console.log("key=q");
      close();
    }
  }

  input.setRawMode(true);
  input.on("data", onData);
  if (mode === "successor") {
    console.log("successor-ready");
  } else {
    decision = setTimeout(() => settle("unknown"), deadline);
    process.stdout.write(backgroundQuery);
  }
}

if (import.meta.main) runFixture(process.argv[2], Number(process.argv[3]));
