import { getCliColors, resolveCliColorEnabled } from "../colors";
import { getDisplayWidth } from "../text-display-width";
import {
  clearCurrentLine,
  moveCursorDown,
  moveCursorUp,
  restoreCursor,
  saveCursor,
} from "./screen";

interface InlinePromptRenderState {
  renderedRows: number;
  cursorRow: number;
}

export interface InlinePromptRenderer {
  writeHint(label: string, text: string): void;
  clear(): void;
  render(options: { prefixText: string; ghostText: string }): void;
}

function getTerminalColumns(stdout: NodeJS.WritableStream): number | undefined {
  const columns = (stdout as NodeJS.WritableStream & { columns?: number }).columns;
  if (typeof columns !== "number" || !Number.isFinite(columns) || columns <= 0) {
    return undefined;
  }

  return Math.max(1, Math.floor(columns));
}

function getRenderedRows(displayWidth: number, columns: number | undefined): number {
  if (!columns) {
    return 1;
  }

  return Math.max(1, Math.ceil(Math.max(displayWidth, 1) / columns));
}

function getCursorRow(
  displayWidth: number,
  cursorBackColumns: number,
  columns: number | undefined,
): number {
  if (!columns) {
    return 0;
  }

  const prefixWidth = Math.max(0, displayWidth - Math.max(0, cursorBackColumns));
  if (prefixWidth <= 0) {
    return 0;
  }

  return Math.floor((prefixWidth - 1) / columns);
}

function clearInlinePromptFrame(
  stdout: NodeJS.WritableStream,
  state: InlinePromptRenderState | undefined,
): void {
  if (!state) {
    clearCurrentLine(stdout);
    return;
  }

  stdout.write("\r");
  moveCursorUp(stdout, state.cursorRow);

  for (let rowIndex = 0; rowIndex < state.renderedRows; rowIndex += 1) {
    clearCurrentLine(stdout);
    if (rowIndex < state.renderedRows - 1) {
      moveCursorDown(stdout, 1);
      stdout.write("\r");
    }
  }

  stdout.write("\r");
  moveCursorUp(stdout, state.renderedRows - 1);
}

function renderInlinePromptFrame(options: {
  stdout: NodeJS.WritableStream;
  prefixText: string;
  ghostText: string;
  dim: (text: string) => string;
  previousState: InlinePromptRenderState | undefined;
}): InlinePromptRenderState {
  clearInlinePromptFrame(options.stdout, options.previousState);

  const columns = getTerminalColumns(options.stdout);
  const displayText = `${options.prefixText}${options.ghostText}`;

  options.stdout.write(options.prefixText);
  saveCursor(options.stdout);
  if (options.ghostText.length > 0) {
    options.stdout.write(options.dim(options.ghostText));
  }
  restoreCursor(options.stdout);

  const displayWidth = getDisplayWidth(displayText);
  const prefixWidth = getDisplayWidth(options.prefixText);

  return {
    renderedRows: getRenderedRows(displayWidth, columns),
    cursorRow: getCursorRow(prefixWidth, 0, columns),
  };
}

export function createInlinePromptRenderer(
  stdout: NodeJS.WritableStream,
  colorEnabled = resolveCliColorEnabled(),
): InlinePromptRenderer {
  const { dim } = getCliColors({ colorEnabled }, stdout);
  let renderState: InlinePromptRenderState | undefined;

  return {
    writeHint(label, text) {
      stdout.write(`${dim(`${label}: ${text}`)}\n`);
    },
    clear(): void {
      clearInlinePromptFrame(stdout, renderState);
      renderState = undefined;
    },
    render(options): void {
      renderState = renderInlinePromptFrame({
        stdout,
        dim,
        prefixText: options.prefixText,
        ghostText: options.ghostText,
        previousState: renderState,
      });
    },
  };
}
