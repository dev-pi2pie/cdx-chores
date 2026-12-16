// Run inside a disposable Ghostty pane. Only report the launch options relevant
// to the fixture. Paths, process arguments and the rest of the environment stay private.
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const executable = join(process.env.GHOSTTY_BIN_DIR ?? "", "ghostty");
const expectedFile = process.argv[2];
function ps(pid: number, fields: string): string {
  return execFileSync("/bin/ps", ["-ww", "-p", String(pid), "-o", fields], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 500,
  }).trim();
}

function launchMode() {
  for (let pid = process.ppid, depth = 0; pid > 1 && depth < 16; depth++) {
    const row = /^(\d+)\s+(.+)$/u.exec(ps(pid, "ppid=,comm="));
    if (!row) break;
    if (row[2] === executable) {
      const args = ps(pid, "args=");
      if (args === executable) return "default";
      if (
        expectedFile &&
        args === executable + " --config-default-files=false --config-file=" + expectedFile
      )
        return "fixture custom file";
      return "other arguments";
    }
    pid = Number(row[1]);
  }
  return "owner unavailable";
}

console.log(
  JSON.stringify({
    ghostty: process.env.TERM_PROGRAM === "ghostty",
    pane: Boolean(process.env.GHOSTTY_SURFACE_ID),
    hintUnset: !process.env.CDX_CHORES_GHOSTTY_LAUNCH_HINT,
    launch: launchMode(),
  }),
);
