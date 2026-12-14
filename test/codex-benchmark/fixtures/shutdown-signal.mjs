// Preloaded only by the fixture caller. The parent test observes its actual exit.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

const kill = process.kill;
const servers = [{ home: process.env.CODEX_HOME, executable: process.env.CDX_CHORES_CODEX_PATH }];
if (process.env.FIXTURE_SECOND_HOME) {
  servers.push({
    home: process.env.FIXTURE_SECOND_HOME,
    executable: process.env.FIXTURE_SECOND_EXECUTABLE,
  });
}

if (process.env.FIXTURE_HOLD_AFTER_CLOSE === "1") {
  const before = process.listenerCount("SIGHUP");
  process.once("beforeExit", () => {
    writeFileSync(
      join(process.env.CODEX_HOME, "caller-idle"),
      JSON.stringify({ before, after: process.listenerCount("SIGHUP") }),
    );
    setTimeout(() => {}, 5_000);
  });
}

if (process.env.FIXTURE_CALLER_SIGNAL) {
  process.once(process.env.FIXTURE_CALLER_SIGNAL, () => {
    process.exitCode = 42;
  });
}

if (process.env.FIXTURE_RECORD_APP_SERVER === "1") {
  // Bun's named spawn import sees the patch when the built-in is loaded through require.
  const childProcess = createRequire(import.meta.url)("node:child_process");
  const spawn = childProcess.spawn;
  // A normal exit without a spawn must be distinguishable from missing evidence.
  const recordNoSpawn = () => {
    writeFileSync(join(process.env.CODEX_HOME, "app-server-spawn"), "not-attempted\n", {
      flag: "wx",
    });
  };
  if (process.env.FIXTURE_ALLOW_NO_APP_SERVER === "1") process.once("exit", recordNoSpawn);
  childProcess.spawn = (executable, args, options) => {
    const owner = servers.find(
      (server) => executable === server.executable || executable === server.executable?.trim(),
    );
    if (!owner || args?.[0] !== "app-server") return spawn(executable, args, options);
    process.off("exit", recordNoSpawn);
    const receipt = join(owner.home, "app-server-spawn");
    writeFileSync(receipt, "starting", { flag: "wx" });
    // Exercise an actual failed spawn after the driver has verified the synthetic server.
    const target =
      process.env.FIXTURE_REJECT_APP_SERVER === "1"
        ? join(owner.home, "missing-app-server")
        : executable;
    const child = spawn(target, args, options);
    // A partial write may contain a shorter, valid-looking PID.
    writeFileSync(receipt, `${child.pid ?? "not-started"}\n`);
    if (process.env.FIXTURE_READ_TURN_AFTER_EXIT === "1") {
      const write = child.stdin.write;
      child.stdin.write = function (chunk, ...args) {
        if (JSON.parse(chunk).method === "turn/start") {
          child.stdout.pause();
          child.stdout.prependOnceListener("data", () => {
            writeFileSync(join(owner.home, "turn-read-exit-code"), String(child.exitCode));
          });
          child.once("exit", () => child.stdout.resume());
        }
        return write.call(this, chunk, ...args);
      };
    }
    return child;
  };
  syncBuiltinESMExports();
}

process.kill = function (pid, signal) {
  if (signal !== "SIGTERM" && signal !== "SIGKILL") return kill.call(this, pid, signal);
  const owner = servers.find(({ home }) => {
    const path = join(home, "leader.pid");
    return existsSync(path) && Math.abs(pid) === Number(readFileSync(path, "utf8"));
  });
  if (owner) {
    appendFileSync(
      join(owner.home, "signals.jsonl"),
      JSON.stringify({ pid, signal, at: Date.now() }) + "\n",
    );
    if (process.env.FIXTURE_ESCALATION === "deny-all") {
      throw Object.assign(new Error(`Fixture denied app-server ${signal}.`), { code: "EPERM" });
    }
    if (signal === "SIGTERM" && process.env.FIXTURE_ESCALATION === "fail-term") {
      throw Object.assign(new Error("Fixture failed app-server SIGTERM."), { code: "EIO" });
    }
    if (signal === "SIGKILL") {
      if (process.env.FIXTURE_ESCALATION === "denied") {
        throw Object.assign(new Error("Fixture denied app-server SIGKILL."), { code: "EPERM" });
      }
      if (process.env.FIXTURE_ESCALATION === "undelivered") return true;
    }
  }
  return kill.call(this, pid, signal);
};
