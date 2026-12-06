import { countDisplayRows, getDisplayWidth } from "../text-display-width";

/** Own the terminal rows occupied by a redrawable block, including after a shrink. */
export function createReflowingTerminalBlock(terminal: NodeJS.WriteStream) {
  let previous: string[] = [];
  let previousColumns = 80;
  const columns = () =>
    Number.isSafeInteger(terminal.columns) && terminal.columns > 0 ? terminal.columns : 80;

  function clear(): void {
    if (previous.length === 0) return;
    const width = Math.min(previousColumns, columns());
    const rows = previous.reduce((sum, line) => sum + countDisplayRows(line, width), 0);
    const up = rows > 1 ? `\x1b[${rows - 1}A` : "";
    terminal.write(`\r${up}`);
    for (let row = 0; row < rows; row++) {
      terminal.write("\x1b[2K");
      if (row < rows - 1) terminal.write("\x1b[1B\r");
    }
    terminal.write(`\r${up}`);
    previous = [];
  }

  return {
    columns,
    clear,
    render(lines: string[], styled: string) {
      const width = columns();
      // Overwrite before erasing the tail so a frame never starts with a blank row.
      // Leave the rightmost cell alone: writing there can put the cursor in wrap-pending state.
      if (
        previous.length === 1 &&
        lines.length === 1 &&
        getDisplayWidth(previous[0]!) < Math.min(previousColumns, width) &&
        getDisplayWidth(lines[0]!) < width
      ) {
        terminal.write(`\r${styled}\x1b[K`);
      } else {
        clear();
        terminal.write(styled);
      }
      previous = lines;
      previousColumns = width;
    },
  };
}
