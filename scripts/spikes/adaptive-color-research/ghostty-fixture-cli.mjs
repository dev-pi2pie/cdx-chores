// Observe the actual child and its IPC reply, even when fallback is expected.
// A missing worker can produce the same Doctor report but cannot send a reply.
import { subscribe } from "node:diagnostics_channel";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const { args, format, tty, supplied, bin, stallWorker } = JSON.parse(
  readFileSync("request.json", "utf8"),
);
const workers = [];
subscribe("child_process", ({ process: child }) => {
  child.once("spawn", () => {
    if (!child.channel || child.spawnargs.at(-1) !== process.env.GHOSTTY_BIN_DIR) return;
    const trace = { replies: [] };
    workers.push(trace);
    child.ref();
    if (stallWorker) child.kill("SIGSTOP");
    child.on("message", (message) => trace.replies.push(message));
    child.once("exit", (code, signal) => Object.assign(trace, { code, signal }));
  });
});
process.once("beforeExit", () => writeFileSync("workers.json", JSON.stringify(workers)));
if (tty) {
  process[tty].isTTY = true;
  process[tty].getColorDepth = () => 24;
}
if (format === "bin") {
  process.argv = [process.execPath, bin, ...args];
  await import("./esm/bin.mjs");
} else {
  const { runCli } =
    format === "cjs"
      ? createRequire(import.meta.url)("./cjs/index.cjs")
      : await import("./esm/index.mjs");
  await runCli(["node", "cli", ...args], { terminalTheme: supplied });
}
