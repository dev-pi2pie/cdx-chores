import { safeTerminalText } from "../terminal-text";
import { truncateToDisplayWidth } from "../text-display-width";
import { createReflowingTerminalBlock } from "./reflowing-block";

export const BRAILLE_WAITING_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;
const FIRST_FRAME_DELAY_MS = 250;
const FRAME_INTERVAL_MS = 100;

type Schedule = (callback: () => void, delayMs: number) => () => void;

interface WaitingIndicator {
  updateLabel(label: string): void;
  stop(): void;
}

const scheduleTimeout: Schedule = (callback, delayMs) => {
  const timer = setTimeout(callback, delayMs).unref();
  return () => clearTimeout(timer);
};

/** Open one uninterrupted wait. The caller stops it before printing or prompting. */
export function startWaitingIndicator(
  stream: NodeJS.WritableStream,
  label: string,
  options: {
    accent?: (text: string) => string;
    env?: NodeJS.ProcessEnv;
    schedule?: Schedule;
  } = {},
): WaitingIndicator {
  const terminal = stream as NodeJS.WriteStream;
  if (!terminal.isTTY || (options.env ?? process.env).TERM === "dumb") {
    return { updateLabel() {}, stop() {} };
  }

  const block = createReflowingTerminalBlock(terminal);
  const schedule = options.schedule ?? scheduleTimeout;
  let currentLabel = safeTerminalText(label);
  let frameIndex = -1;
  let stopped = false;

  function redraw() {
    if (stopped || frameIndex < 0) return;
    const frame = BRAILLE_WAITING_FRAMES[frameIndex] ?? BRAILLE_WAITING_FRAMES[0];
    const line = truncateToDisplayWidth(`${frame} ${currentLabel}`, block.columns() - 1).trimEnd();
    if (line) {
      block.render([line], options.accent?.(line) ?? line);
    } else {
      block.clear();
    }
  }

  function tick() {
    if (stopped) return;
    frameIndex = (frameIndex + 1) % BRAILLE_WAITING_FRAMES.length;
    redraw();
    if (!stopped) cancelTick = schedule(tick, FRAME_INTERVAL_MS);
  }

  let cancelTick = schedule(tick, FIRST_FRAME_DELAY_MS);
  terminal.on("resize", redraw);

  return {
    updateLabel(nextLabel) {
      if (!stopped) currentLabel = safeTerminalText(nextLabel);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      cancelTick();
      terminal.off("resize", redraw);
      block.clear();
    },
  };
}
