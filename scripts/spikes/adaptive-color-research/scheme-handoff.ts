/// <reference types="bun" />
// Run with Bun. Each reader is a fresh Node process on the same disposable foreground PTY.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { readSchemeInFixture } from "./scheme-reader.ts";

const fixture = fileURLToPath(import.meta.url);
const query = "\x1b[?996n";
const light = "\x1b[?997;2n";
const dark = "\x1b[?997;1n";
const cases = [
  "control",
  "fragmented",
  "missing",
  "timeout",
  "interrupt",
  "stale",
  "current-first",
  "competing",
] as const;
type Trial = (typeof cases)[number];
const hasTwoCallers = (name: string) => name === "current-first" || name === "competing";
const mark = (s: string) => writeSync(2, "<" + s + ">");
const stty = (...args: string[]) =>
  execFileSync("stty", args, { stdio: [0, "pipe", 2], encoding: "utf8" }).trim();

async function waitFor(test: () => boolean, name: string) {
  const end = performance.now() + 4_000;
  while (!test()) {
    assert(performance.now() < end, "Timed out waiting for " + name);
    await delay(2);
  }
}

function runNode(...args: string[]) {
  const child = spawnSync(process.execPath, [fixture, ...args], {
    stdio: [0, "pipe", 2],
    encoding: "utf8",
    timeout: 4_000,
  });
  if (child.error) throw child.error;
  assert.equal(child.status, 0, "Fixture failed: " + args[0]);
  return child.stdout.trim();
}

async function session(dir: string) {
  // Establish a canonical shell queue. Only the fixture owns this PTY.
  stty("sane", "-echo");
  const original = stty("-g");
  for (const name of cases) {
    assert.equal(stty("-g"), original, "Mode at trial start");
    mark(name + ":before");
    await waitFor(() => existsSync(join(dir, name)), "prequeued key");
    if (name === "stale") runNode("earlier", name);
    const competing = hasTwoCallers(name)
      ? spawn(process.execPath, [fixture, "earlier", name], { stdio: [0, "ignore", 2] })
      : undefined;
    const earlierExit = competing && new Promise((resolve) => competing.once("exit", resolve));
    if (competing) await waitFor(() => existsSync(join(dir, name + "-ready")), "earlier request");
    const report = JSON.parse(runNode("candidate", name));
    const modesMatch = stty("-g") === original;
    mark(name + ":exited");
    if (competing) {
      writeFileSync(join(dir, name + "-release"), "");
      assert.equal(await earlierExit, 0);
    }
    const keys = runNode("successor");
    const successorModeMatches = stty("-g") === original;
    mark(name + ":result=" + JSON.stringify({ ...report, keys, modesMatch, successorModeMatches }));
    // Start each pair from the same settings after the successor has consumed its line.
    if (stty("-g") !== original) stty(original);
  }
}

async function candidate(name: Trial) {
  execFileSync(
    "python3",
    ["-c", "import os,sys; sys.exit(os.tcgetpgrp(0) != os.getpgid(os.getppid()))"],
    { stdio: [0, "ignore", 2] },
  );
  mark(name + ":pid=" + process.pid);
  if (name === "control") {
    await waitFor(
      () => existsSync(join(process.env.CDX_SCHEME_PTY!, "control-queued")),
      "control key",
    );
    console.log(JSON.stringify({ outcome: "unread", scheme: null }));
  } else {
    console.log(
      JSON.stringify(await readSchemeInFixture((size) => mark(name + ":received=" + size))),
    );
  }
}

function successor() {
  const buffer = Buffer.alloc(256);
  let hex = "";
  mark("successor-ready");
  while (!hex.endsWith("0a")) {
    const n = readSync(0, buffer, 0, buffer.length, null);
    assert(n > 0 && hex.length < 1024);
    hex += buffer.subarray(0, n).toString("hex");
  }
  console.log(hex);
}

async function replay(requireClean: boolean) {
  const node = process.env.CDX_RESEARCH_NODE ?? "node";
  const dir = mkdtempSync(join(tmpdir(), "cdx-scheme-handoff-"));
  let output = "";
  const child = Bun.spawn([node, fixture, "session", dir], {
    env: { ...process.env, CDX_SCHEME_PTY: dir },
    terminal: {
      data(_terminal, bytes) {
        output += Buffer.from(bytes).toString("latin1");
      },
    },
    timeout: 25_000,
  });
  const pty = child.terminal!;
  let failedChecks = 0;
  try {
    for (const name of cases) {
      const before = "<" + name + ":before>";
      await waitFor(() => output.includes(before), name);
      const start = output.indexOf(before);
      const current = () => output.slice(start);
      const pair = hasTwoCallers(name);
      if (!pair) pty.write("a");
      writeFileSync(join(dir, name), "");
      await waitFor(() => current().includes("<" + name + ":pid="), "candidate start");
      if (name !== "control")
        await waitFor(() => current().split(":pid=")[1]?.includes(query) === true, "current query");
      if (name === "control") {
        pty.write("b");
        writeFileSync(join(dir, "control-queued"), "");
      }
      if (name === "fragmented") {
        pty.write("b" + light.slice(0, 4));
        if (requireClean) await delay(30);
        else
          await waitFor(
            () => current().includes("<fragmented:received=6>"),
            "partial reply with two keys",
          );
        pty.write(light.slice(4));
      }
      if (name === "missing" || name === "timeout" || name === "interrupt") pty.write("b");
      if (name === "interrupt") {
        if (requireClean) await delay(30);
        else
          await waitFor(
            () => current().includes("<interrupt:received=2>"),
            "keys before interruption",
          );
        const pid = Number(/:pid=(\d+)>/.exec(current())![1]);
        process.kill(pid, "SIGINT");
      }
      if (name === "stale") pty.write("b" + light);
      if (pair) {
        // Both requests are outstanding. Vary only the order in which replies arrive.
        pty.write(name === "current-first" ? dark : light);
        await waitFor(() => current().includes("<" + name + ":received="), "first reply");
        // An improved reader may still be waiting for its own reply in the strict competing case.
        if (requireClean && name === "competing") await delay(40);
        else await waitFor(() => current().includes("<earlier-reading>"), "first caller finished");
        pty.write(name === "current-first" ? light : dark);
        await waitFor(() => current().includes("<earlier-reading>"), "earlier caller");
        // Complete its canonical line only after the current caller has exited.
        pty.write("\n");
        await waitFor(() => /<earlier-bytes=[0-9a-f]+>/.test(current()), "competing reply");
      }
      await waitFor(() => current().includes("<successor-ready>"), "fresh reader");
      const late = ["timeout", "interrupt", "stale"].includes(name) ? dark : "";
      pty.write(late + "c\n");
      const pattern = new RegExp("<" + name + ":result=(\\{[^>]+\\})>");
      await waitFor(() => pattern.test(current()), "complete result");
      const result = JSON.parse(current().match(pattern)![1]!);
      const controlKeys = Buffer.from(pair ? "c\n" : "abc\n").toString("hex");
      if (name === "control") {
        assert.equal(result.keys, controlKeys);
        assert(result.modesMatch && result.successorModeMatches);
      } else if (!requireClean) {
        const expected =
          name === "timeout" || name === "missing"
            ? "timeout"
            : name === "interrupt"
              ? "interrupt"
              : "reply";
        assert.equal(result.outcome, expected);
        if (expected === "reply")
          assert.equal(result.scheme, name === "current-first" ? "dark" : "light");
        assert.equal(result.keys, Buffer.from(late + "c\n").toString("hex"));
        if (name === "competing")
          assert(
            current().includes("<earlier-bytes=" + Buffer.from(dark + "\n").toString("hex") + ">"),
          );
      }
      const keysPreserved = result.keys === controlKeys;
      const expectedOutcome =
        name === "control"
          ? "unread"
          : name === "fragmented" || pair
            ? "reply"
            : name === "interrupt"
              ? "interrupt"
              : "timeout";
      const correctResult =
        result.outcome === expectedOutcome &&
        result.scheme === (pair ? "dark" : name === "fragmented" ? "light" : null);
      const correctEarlier =
        !pair ||
        current().includes("<earlier-bytes=" + Buffer.from(light + "\n").toString("hex") + ">");
      const passed =
        keysPreserved &&
        result.modesMatch &&
        result.successorModeMatches &&
        correctResult &&
        correctEarlier;
      if (name === "current-first") assert(passed, "Two-caller positive control failed");
      if (!passed) failedChecks++;
      console.log(name, passed ? "PASS" : "FAIL", JSON.stringify(result));
    }
    assert.equal(await child.exited, 0);
    console.log(
      "Shell handoff:",
      failedChecks ? "FAIL" : "PASS",
      "(" + failedChecks + " failed trials)",
    );
    if (requireClean && failedChecks) process.exitCode = 1;
  } finally {
    if (child.exitCode === null) child.kill();
    await child.exited;
    pty.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const [role, arg] = process.argv.slice(2);
if (role && role !== "--require-clean")
  assert(
    process.env.CDX_SCHEME_PTY && existsSync(process.env.CDX_SCHEME_PTY),
    "Requires the disposable PTY driver",
  );
if (role === "session") {
  assert.equal(arg, process.env.CDX_SCHEME_PTY);
  await session(process.env.CDX_SCHEME_PTY!);
} else if (role === "candidate") await candidate(arg as Trial);
else if (role === "successor") successor();
else if (role === "earlier") {
  writeSync(2, query);
  if (arg && hasTwoCallers(arg)) {
    const dir = process.env.CDX_SCHEME_PTY!;
    writeFileSync(join(dir, arg + "-ready"), "");
    await waitFor(() => existsSync(join(dir, arg + "-release")), "competing reader exit");
    mark("earlier-reading");
    const buffer = Buffer.alloc(128);
    const n = readSync(0, buffer, 0, buffer.length, null);
    mark("earlier-bytes=" + buffer.subarray(0, n).toString("hex"));
  }
} else if ((!role || role === "--require-clean") && typeof Bun !== "undefined")
  await replay(role === "--require-clean");
else throw Error("Run this disposable PTY experiment with Bun.");
