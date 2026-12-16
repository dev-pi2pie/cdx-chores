import type {
  BenchmarkSelection,
  BenchmarkTrial,
  BenchmarkWorkloadOptions,
} from "../../adapters/codex/benchmark/types";
import type { CodexSessionRetention } from "../../utils/codex-session-retention";
import { getCliColors } from "../colors";
import { checkedBenchmarkCounts } from "../configuration/workload";
import { writeSessionRetention } from "../session-retention";
import { safeTerminalText } from "../terminal-text";
import { getDisplayWidth, truncateToDisplayWidth } from "../text-display-width";
import { createReflowingTerminalBlock } from "../tui/reflowing-block";
import { BRAILLE_WAITING_FRAMES } from "../tui/waiting-indicator";
import type { CliRuntime } from "../types";
import { benchmarkSpeedLabel, benchmarkTrialLabel, formatBenchmarkTokenCount } from "./render";
import { benchmarkTrialTokenUsage, createTokenUsageAccumulator } from "./usage";

const DRAW_INTERVAL_MS = 100;
const BRAILLE_DELAY_MS = 250;

function formatReportedTotal(count: number | null | undefined, partial: boolean): string {
  const value = formatBenchmarkTokenCount(count);
  return `${value}${count == null ? "" : " tokens"}${partial ? " (partial)" : ""}`;
}

export function createBenchmarkProgress(
  runtime: CliRuntime,
  workload: BenchmarkWorkloadOptions,
  options: {
    counts?: ReturnType<typeof checkedBenchmarkCounts>;
    sessionRetention?: CodexSessionRetention;
    transient?: boolean;
    showTokenUsage?: boolean;
    now?: () => number;
  } = {},
) {
  const { pairs, measured, warmups, total } = options.counts ?? checkedBenchmarkCounts(workload);
  const stream = runtime.stderr as NodeJS.WriteStream;
  const tty = Boolean(stream.isTTY);
  const frame = tty ? createReflowingTerminalBlock(stream) : undefined;
  const colors = getCliColors(runtime, stream);
  const now = options.now ?? (() => performance.now());
  const usage =
    !options.transient && options.showTokenUsage ? createTokenUsageAccumulator() : undefined;
  let position = 0;
  let active: { selection: BenchmarkSelection; since: number; streaming: boolean } | undefined;
  let previousLine: string | undefined;
  let stopped = false;

  if (!options.transient) {
    const plural = pairs === 1 ? "" : "s";
    stream.write(
      `${pairs} combination${plural} · ${measured} measured trial${measured === 1 ? "" : "s"} + ${warmups} warm-up${plural}\n`,
    );
    const source =
      runtime.configuration?.sections["codex-bench"].effective?.["session-retention"]?.source;
    writeSessionRetention(runtime, stream, options.sessionRetention, source);
  }

  function draw(force = false): void {
    if (!frame || !active) return;
    const width = Math.max(0, frame.columns() - 1);
    const { selection, since, streaming } = active;
    const prefix = `[${position}/${total}]`;
    const model = safeTerminalText(selection.model ?? "Inherited model");
    const speed =
      selection.requestedSpeed === null
        ? "Inherited speed"
        : `${benchmarkSpeedLabel(selection.requestedSpeed)} requested`;
    const trial = benchmarkTrialLabel(selection, workload.runs);
    const elapsed = Math.max(0, now() - since);
    const waitingFrame =
      !streaming && elapsed >= BRAILLE_DELAY_MS
        ? BRAILLE_WAITING_FRAMES[
            Math.floor((elapsed - BRAILLE_DELAY_MS) / DRAW_INTERVAL_MS) %
              BRAILLE_WAITING_FRAMES.length
          ]
        : undefined;
    const phase = streaming ? "Streaming" : "Waiting for text";
    const animatedPhase = waitingFrame ? `${phase} ${waitingFrame}` : phase;
    const seconds = `${(elapsed / 1_000).toFixed(1)} s`;
    const compact = `${prefix} ${streaming ? "Streaming" : "Waiting"} ${seconds}`;
    const countAndTime = `${prefix} ${seconds}`;
    const choices = [
      `${prefix} ${model} · ${speed} · ${trial} · ${animatedPhase} · ${seconds} elapsed`,
      `${prefix} ${model} · ${speed} · ${animatedPhase} · ${seconds}`,
      `${prefix} ${model} · ${animatedPhase} · ${seconds}`,
      `${prefix} ${animatedPhase} · ${seconds}`,
      ...(waitingFrame ? [`${prefix} Waiting ${waitingFrame} ${seconds}`] : []),
      compact,
      countAndTime,
    ];
    const line =
      choices.find((choice) => getDisplayWidth(choice) <= width) ??
      truncateToDisplayWidth(countAndTime, width);
    if (force || line !== previousLine) frame.render([line], colors.cyan(line));
    previousLine = line;
  }

  function clear(): void {
    active = undefined;
    previousLine = undefined;
    frame?.clear();
  }

  const resize = () => draw(true);
  const timer = tty ? setInterval(draw, DRAW_INTERVAL_MS) : undefined;
  timer?.unref();
  if (tty) stream.on("resize", resize);

  return {
    start(selection: BenchmarkSelection) {
      if (!frame || stopped) return;
      position++;
      active = { selection, since: now(), streaming: false };
      draw(true);
    },
    firstText() {
      if (!active || active.streaming) return;
      active.streaming = true;
      draw(true);
    },
    finish(trial: BenchmarkTrial) {
      clear();
      if (stopped || !usage || !trial.inferenceAttempted) return;
      const trialUsage = benchmarkTrialTokenUsage(trial);
      usage.add(trialUsage);
      const { totals, partial } = usage.snapshot();
      const label = benchmarkTrialLabel(trial, workload.runs);
      const model = safeTerminalText(trial.model ?? trial.resolvedModel ?? "Inherited model");
      const speed = benchmarkSpeedLabel(trial.requestedSpeed);
      const reported = formatReportedTotal(trialUsage.counts?.totalTokens, trialUsage.partial);
      const cumulative = formatReportedTotal(totals.totalTokens, partial);
      stream.write(
        `${label} · ${model} · ${speed} · reported ${reported} · cumulative ${cumulative}\n`,
      );
    },
    stop() {
      if (stopped) return;
      stopped = true;
      if (timer) clearInterval(timer);
      if (tty) stream.off("resize", resize);
      clear();
    },
  };
}
