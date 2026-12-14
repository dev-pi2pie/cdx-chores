import { spawn } from "node:child_process";

// An abort may emit "error" before the process has closed. Wait for "close"
// so the owner never removes the parser bundle while a child is using it.
export function runChild(
  executable,
  args,
  { signal, cwd, env, input, timeout = 30000, capture = false, maxOutputBytes = 16384 },
) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      env,
      stdio: [input === undefined ? "ignore" : "pipe", capture ? "pipe" : "ignore", "pipe"],
    });
    let output = "";
    let diagnostic = "";
    let failure;
    // Keep the deadline through stream closure. The direct child may have
    // exited while another process still holds a copy of a pipe.
    function stop(error) {
      failure ??= error;
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      child.stdin?.destroy();
      child.stdout?.destroy();
      child.stderr.destroy();
    }
    const abort = () => stop(signal.reason);
    const timer = setTimeout(
      () => stop(Error(executable + " timed out after " + timeout + " ms")),
      timeout,
    );
    signal?.addEventListener("abort", abort, { once: true });
    // Keep a failure tail without repeating runtime warnings for every sample.
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      diagnostic = (diagnostic + chunk).slice(-4096);
    });
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk) => {
      if (Buffer.byteLength(output) + Buffer.byteLength(chunk) > maxOutputBytes)
        return stop(Error("Child output exceeded " + maxOutputBytes + " bytes"));
      output += chunk;
    });
    child.on("error", (error) => {
      failure ??= error;
    });
    child.stdin?.on("error", (error) => {
      failure ??= error;
    });
    child.on("close", (code, stoppedBy) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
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
