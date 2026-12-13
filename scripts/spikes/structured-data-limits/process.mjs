import { spawn } from "node:child_process";

// An abort may emit "error" before the process has closed. Wait for "close"
// so the owner never removes the parser bundle while a child is using it.
export function runChild(executable, args, { signal, cwd, input, timeout = 30000 }) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      signal,
      cwd,
      timeout,
      killSignal: "SIGKILL",
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    });
    let output = "";
    let diagnostic = "";
    let failure;
    // Keep a failure tail without repeating runtime warnings for every sample.
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      diagnostic = (diagnostic + chunk).slice(-4096);
    });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.on("error", (error) => {
      failure = error;
    });
    child.stdin?.on("error", (error) => {
      failure ??= error;
    });
    child.on("close", (code, stoppedBy) => {
      if (signal?.aborted) reject(signal.reason);
      else if (failure) reject(failure);
      else if (code !== 0)
        reject(
          Error(executable + " exited with " + (stoppedBy ?? code) + "\n" + diagnostic.trimEnd()),
        );
      else resolve(output);
    });
    child.stdin?.end(input);
  });
}
