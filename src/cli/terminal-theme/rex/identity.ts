import { execFile } from "node:child_process";
import { fstatSync, type Stats } from "node:fs";
import { stat } from "node:fs/promises";
import { isatty } from "node:tty";
import { promisify } from "node:util";
import type { CliRuntime } from "../../types";

const ps = promisify(execFile);

export function invocationTerminal(runtime: CliRuntime): Stats | undefined {
  let device: Stats | undefined;
  for (const stream of [runtime.stdin, runtime.stdout, runtime.stderr]) {
    if (!("fd" in stream) || typeof stream.fd !== "number" || !isatty(stream.fd)) continue;
    const current = fstatSync(stream.fd);
    if (device && (current.dev !== device.dev || current.rdev !== device.rdev)) return;
    device = current;
  }
  return device;
}

export interface RexProcesses {
  child?: { pid?: number } | null;
  foreground?: { pid?: number } | null;
}

export async function belongsToRexBlock(
  device: Stats,
  platform: NodeJS.Platform,
  processes: RexProcesses,
  signal: AbortSignal,
): Promise<boolean> {
  const child = processes.child?.pid;
  if (!child || !Number.isSafeInteger(child) || child < 1) return false;
  if (platform === "win32")
    return child === process.pid || processes.foreground?.pid === process.pid;
  // Compare controlling terminals even when stdout is piped. A detached process
  // can retain an open terminal fd and a valid block ID from its parent.
  const ids = [...new Set([child, process.pid])];
  const { stdout } = await ps("/bin/ps", ["-p", ids.join(","), "-o", "pid=,tty="], {
    signal,
    maxBuffer: 1024,
  });
  const rows = stdout
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/));
  if (rows.length !== ids.length || !ids.every((pid) => rows.some((row) => row[0] === String(pid))))
    return false;
  const tty = rows[0]?.[1];
  if (!tty || !/^(?:tty[\w.-]*|pts\/\d+)$/u.test(tty) || !rows.every((row) => row[1] === tty))
    return false;
  const controlling = await stat("/dev/" + tty);
  return (
    controlling.isCharacterDevice() &&
    controlling.dev === device.dev &&
    controlling.rdev === device.rdev
  );
}
