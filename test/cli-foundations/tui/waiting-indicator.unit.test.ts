import { expect, test } from "bun:test";
import { PassThrough } from "node:stream";

import { getCliColors, getCliPalette, getCliPaletteAccent } from "../../../src/cli/colors";
import { startWaitingIndicator } from "../../../src/cli/tui/waiting-indicator";

class CapturedTerminal extends PassThrough {
  text = "";

  constructor(
    public columns = 80,
    public isTTY = true,
  ) {
    super();
    this.setEncoding("utf8");
    this.on("data", (chunk: string) => {
      this.text += chunk;
    });
  }

  resize(columns: number) {
    this.columns = columns;
    this.emit("resize");
  }
}

function createClock() {
  let now = 0;
  let pending: { at: number; callback: () => void } | undefined;
  return {
    schedule(callback: () => void, delayMs: number) {
      if (pending) throw new Error("Expected at most one pending timer.");
      const task = { at: now + delayMs, callback };
      pending = task;
      return () => {
        if (pending === task) pending = undefined;
      };
    },
    advanceTo(time: number) {
      while (pending && pending.at <= time) {
        const task = pending;
        now = task.at;
        pending = undefined;
        task.callback();
      }
      now = time;
    },
    hasPending: () => Boolean(pending),
  };
}

test("stopping before the first frame leaves the cursor and following output alone", () => {
  const terminal = new CapturedTerminal();
  const clock = createClock();
  const waiting = startWaitingIndicator(terminal, "Profile", { env: {}, schedule: clock.schedule });

  clock.advanceTo(249);
  terminal.resize(20);
  expect(terminal.text).toBe("");
  waiting.stop();
  waiting.stop();
  waiting.updateLabel("Ignored");
  terminal.write("Profile... fallback\n");
  terminal.resize(40);
  clock.advanceTo(1_000);

  expect(terminal.text).toBe("Profile... fallback\n");
  expect(terminal.listenerCount("resize")).toBe(0);
  expect(clock.hasPending()).toBe(false);
});

test("the first frame uses the latest label at the original deadline, then cycles every 100 ms", () => {
  const terminal = new CapturedTerminal();
  const writes: string[] = [];
  terminal.on("data", (chunk: string) => writes.push(chunk));
  const clock = createClock();
  const waiting = startWaitingIndicator(terminal, "Profile", { env: {}, schedule: clock.schedule });

  clock.advanceTo(200);
  waiting.updateLabel("Template");
  clock.advanceTo(249);
  expect(terminal.text).toBe("");
  clock.advanceTo(250);
  expect(terminal.text).toBe("⠋ Template");
  clock.advanceTo(349);
  expect(terminal.text).toBe("⠋ Template");
  waiting.updateLabel("Project");
  clock.advanceTo(350);
  expect(writes).toEqual(["⠋ Template", "\r⠙ Project\x1b[K"]);
  clock.advanceTo(1_249);
  expect(terminal.text.match(/[\u2800-\u28ff]/gu)?.join("")).toBe("⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏");
  clock.advanceTo(1_250);
  expect(writes.slice(1)).toEqual(Array.from("⠙⠹⠸⠼⠴⠦⠧⠇⠏⠋", (frame) => `\r${frame} Project\x1b[K`));
  waiting.stop();
});

test("resize clears reflowed rows and fits printable width before applying the accent", () => {
  const terminal = new CapturedTerminal(20);
  const clock = createClock();
  const waiting = startWaitingIndicator(terminal, "源源源", {
    accent: (line) => `\x1b[36m${line}\x1b[39m`,
    env: {},
    schedule: clock.schedule,
  });

  clock.advanceTo(250);
  expect(terminal.text).toBe("\x1b[36m⠋ 源源源\x1b[39m");
  terminal.text = "";
  terminal.resize(5);
  expect(terminal.text).toBe("\r\x1b[1A\x1b[2K\x1b[1B\r\x1b[2K\r\x1b[1A\x1b[36m⠋ 源\x1b[39m");
  const resized = terminal.text;
  clock.advanceTo(349);
  expect(terminal.text).toBe(resized);
  clock.advanceTo(350);
  expect(terminal.text.endsWith("\r\x1b[36m⠙ 源\x1b[39m\x1b[K")).toBe(true);

  terminal.resize(1);
  terminal.text = "";
  clock.advanceTo(450);
  expect(terminal.text).toBe("");
  terminal.resize(5);
  expect(terminal.text).toBe("\x1b[36m⠹ 源\x1b[39m");
  waiting.stop();
});

test("caller interruption clears once before output and a new wait gets a fresh delay", () => {
  const terminal = new CapturedTerminal();
  const clock = createClock();
  const controller = new AbortController();
  const options = { env: {}, schedule: clock.schedule };
  const waiting = startWaitingIndicator(terminal, "Profile", options);
  controller.signal.addEventListener("abort", () => waiting.stop(), { once: true });

  clock.advanceTo(250);
  controller.abort();
  terminal.write("Revise?\n");
  waiting.stop();
  waiting.updateLabel("Ignored");
  terminal.resize(20);
  clock.advanceTo(1_000);

  const afterPrompt = "⠋ Profile\r\x1b[2K\rRevise?\n";
  expect(terminal.text).toBe(afterPrompt);
  expect(terminal.listenerCount("resize")).toBe(0);
  expect(clock.hasPending()).toBe(false);

  const revision = startWaitingIndicator(terminal, "Revision", options);
  clock.advanceTo(1_249);
  expect(terminal.text).toBe(afterPrompt);
  clock.advanceTo(1_250);
  expect(terminal.text).toBe(afterPrompt + "⠋ Revision");
  revision.stop();
});

test.each([
  { isTTY: false, term: "xterm-256color" },
  { isTTY: true, term: "dumb" },
])("ineligible streams leave logging to the caller ($isTTY, $term)", ({ isTTY, term }) => {
  const terminal = new CapturedTerminal(80, isTTY);
  const clock = createClock();
  let scheduled = false;
  const waiting = startWaitingIndicator(terminal, "Profile", {
    env: { TERM: term },
    schedule(callback, delayMs) {
      scheduled = true;
      return clock.schedule(callback, delayMs);
    },
  });
  terminal.write("Profile...\n");
  waiting.updateLabel("Template");
  clock.advanceTo(500);
  waiting.stop();
  terminal.resize(20);
  clock.advanceTo(1_000);

  expect(terminal.text).toBe("Profile...\n");
  expect(terminal.listenerCount("resize")).toBe(0);
  expect(scheduled).toBe(false);
});

test("a color-disabled TTY draws without SGR and escapes controls in the label", () => {
  const terminal = new CapturedTerminal();
  const clock = createClock();
  const disabledAccent = getCliPaletteAccent(
    getCliPalette({ colorTheme: "dark" }),
    getCliColors({ colorEnabled: false }, terminal),
  );
  const waiting = startWaitingIndicator(terminal, "Draft\n\x1b[2J", {
    accent: disabledAccent,
    env: {},
    schedule: clock.schedule,
  });

  clock.advanceTo(250);
  expect(terminal.text).toBe("⠋ Draft\\u000a\\u001b[2J");
  waiting.stop();
});
