import { startWaitingIndicator } from "../tui/waiting-indicator";
import { printLine } from "./shared";

export type DirectCodexProgressStatus = "done" | "fallback" | "error";

export interface CodexProgressPresenter {
  start(label: string): void;
  update(label: string): void;
  stop(status: DirectCodexProgressStatus): void;
}

export interface CodexProgressSession {
  begin(label: string): void;
  stop(status: DirectCodexProgressStatus): void;
}

export interface DirectCodexProgress {
  stop(status: DirectCodexProgressStatus): void;
}

interface TtyWritableStream extends NodeJS.WritableStream {
  isTTY?: boolean;
}

export function createCodexProgressSession(
  presenter: CodexProgressPresenter,
): CodexProgressSession {
  let active = false;
  let stopped = false;
  return {
    begin(label) {
      if (stopped) return;
      if (active) {
        presenter.update(label);
        return;
      }
      active = true;
      presenter.start(label);
    },
    stop(status) {
      if (stopped || !active) return;
      stopped = true;
      presenter.stop(status);
    },
  };
}

export function createDirectCodexProgressPresenter(
  stream: NodeJS.WritableStream,
): CodexProgressPresenter {
  const ttyStream = stream as TtyWritableStream;
  let label: string | undefined;
  let stopped = false;

  if (!ttyStream.isTTY) {
    return {
      start(nextLabel) {
        if (stopped) return;
        label = nextLabel;
        printLine(stream, `${nextLabel}...`);
      },
      update(nextLabel) {
        if (stopped || label === nextLabel) return;
        label = nextLabel;
        printLine(stream, `${nextLabel}...`);
      },
      stop() {
        stopped = true;
      },
    };
  }

  let indicator: ReturnType<typeof startWaitingIndicator> | undefined;

  return {
    start(nextLabel) {
      if (stopped) return;
      label = nextLabel;
      if (indicator) indicator.updateLabel(nextLabel);
      else indicator = startWaitingIndicator(stream, nextLabel);
    },
    update(nextLabel) {
      if (stopped || label === nextLabel) return;
      label = nextLabel;
      indicator?.updateLabel(nextLabel);
    },
    stop(status) {
      if (stopped || !indicator) return;
      stopped = true;
      indicator.stop();
      indicator = undefined;
      if (label) printLine(stream, `${label}... ${status}`);
    },
  };
}

export function startDirectCodexProgress(
  stream: NodeJS.WritableStream,
  label: string,
): DirectCodexProgress {
  const presenter = createDirectCodexProgressPresenter(stream);
  presenter.start(label);
  return { stop: (status) => presenter.stop(status) };
}
