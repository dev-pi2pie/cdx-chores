// Research fixture for a disposable foreground PTY. A terminal reply shares the key queue.
import assert from "node:assert/strict";
import { fstatSync, writeSync } from "node:fs";

export async function readSchemeInFixture(onInput?: (size: number) => void) {
  const input = process.stdin;
  assert(input.isTTY && process.stderr.isTTY && !input.isRaw);
  assert.equal(fstatSync(0).rdev, fstatSync(2).rdev);
  let wire = "";
  const query = "\x1b[?996n";
  type Outcome = "reply" | "timeout" | "interrupt";
  let timer: NodeJS.Timeout | undefined;
  let receive: ((bytes: Buffer) => void) | undefined;
  let interrupt: (() => void) | undefined;
  try {
    input.setRawMode(true);
    return await new Promise<{ outcome: Outcome; scheme: string | null }>((resolve) => {
      function finish(outcome: Outcome, scheme: string | null = null) {
        resolve({ outcome, scheme });
      }
      receive = (bytes) => {
        wire += bytes.toString("latin1");
        onInput?.(wire.length);
        // oxlint-disable-next-line no-control-regex -- ESC is part of the wire protocol.
        const match = /\x1b\[\?997;([12])n/.exec(wire);
        if (match) finish("reply", match[1] === "2" ? "light" : "dark");
      };
      interrupt = () => finish("interrupt");
      process.once("SIGINT", interrupt);
      input.on("data", receive);
      timer = setTimeout(() => finish("timeout"), 600);
      writeSync(2, query);
    });
  } finally {
    if (timer) clearTimeout(timer);
    if (interrupt) process.off("SIGINT", interrupt);
    if (receive) input.off("data", receive);
    input.pause();
    input.setRawMode(false);
  }
}
