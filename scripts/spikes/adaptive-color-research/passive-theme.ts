// Run a fresh Node process after each pane background change and compare snapshots.
// This probe uses only inherited environment and output-stream capabilities.
import { writeFileSync } from "node:fs";

const [destination, ...extra] = process.argv.slice(2);
if (extra.length) throw new Error("Usage: node passive-theme.ts [new-snapshot.json]");

function capability(output: NodeJS.WriteStream) {
  return {
    tty: output.isTTY === true,
    colorDepth: output.isTTY ? output.getColorDepth() : null,
  };
}

const snapshot = {
  TERM: process.env.TERM ?? null,
  COLORTERM: process.env.COLORTERM ?? null,
  COLORFGBG: process.env.COLORFGBG ?? null,
  stdout: capability(process.stdout),
  stderr: capability(process.stderr),
};
const json = JSON.stringify(snapshot) + "\n";
if (destination) writeFileSync(destination, json, { flag: "wx", mode: 0o600 });
else process.stdout.write(json);
