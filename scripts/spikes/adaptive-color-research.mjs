import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

import { checkContrast } from "./adaptive-color-research/contrast.mjs";
import { backgroundQuery, lightReply } from "./adaptive-color-research/fixture.mjs";
import { checkForegroundHandoff } from "./adaptive-color-research/handoff.mjs";
import { checkPaletteStartup } from "./adaptive-color-research/startup.mjs";

const repoUrl = new URL("../../", import.meta.url);
const repo = fileURLToPath(repoUrl);
const builtCli = fileURLToPath(new URL("dist/esm/bin.mjs", repoUrl));
const fixture = fileURLToPath(new URL("./adaptive-color-research/fixture.mjs", import.meta.url));
const node = process.env.CDX_RESEARCH_NODE ?? "node";
const processTimeoutMs = 5_000;

async function withPty(run, { signal, foregroundSession = false } = {}) {
  let output = "";
  let child;
  const options = {
    data(_terminal, bytes) {
      output += Buffer.from(bytes).toString("latin1");
    },
  };
  // Allocating the PTY at spawn gives the child a controlling terminal. Other fixtures reuse a PTY across spawns.
  let terminal = foregroundSession ? undefined : new Bun.Terminal(options);
  try {
    return await run({
      start(args, env) {
        output = "";
        child = Bun.spawn([node, ...args], {
          cwd: repo,
          env,
          terminal: terminal ?? options,
          timeout: processTimeoutMs,
          signal,
        });
        terminal ??= child.terminal;
        return child;
      },
      async waitFor(marker) {
        const deadline = performance.now() + processTimeoutMs;
        while (!output.includes(marker)) {
          if (performance.now() >= deadline) {
            throw new Error("Missing " + JSON.stringify(marker) + " in " + JSON.stringify(output));
          }
          await delay(1);
        }
        return output;
      },
      write(value) {
        terminal.write(value);
      },
    });
  } finally {
    if (child?.exitCode === null) child.kill();
    terminal?.close();
    await child?.exited;
  }
}

async function checkDeadlines() {
  for (const deadline of [40, 100, 150]) {
    for (const replyDelay of [20, 80, 140, null]) {
      const expectedLight = replyDelay !== null && replyDelay < deadline;
      await withPty(async (pty) => {
        const child = pty.start([fixture, "retain", String(deadline)]);
        await pty.waitFor(backgroundQuery);
        if (replyDelay === null) {
          await pty.waitFor("theme=unknown");
          pty.write("q");
        } else {
          await delay(replyDelay);
          pty.write(lightReply + "q");
        }
        const theme = expectedLight ? "light" : "unknown";
        const output = await pty.waitFor("key=q");
        assert(
          output.includes("theme=" + theme),
          "Unexpected deadline outcome: " + JSON.stringify(output),
        );
        assert.equal(output.includes("consumed-osc"), replyDelay !== null);
        assert.equal(await child.exited, 0);
        console.log(
          "deadline=" +
            deadline +
            " ms, reply=" +
            (replyDelay === null ? "missing" : replyDelay + " ms") +
            " → " +
            theme,
        );
      });
    }
  }
}

async function checkHandoff() {
  await withPty(async (pty) => {
    const child = pty.start([fixture, "retain", "100"]);
    await pty.waitFor(backgroundQuery);
    pty.write(lightReply.slice(0, -2));
    const atTimeout = await pty.waitFor("theme=unknown");
    assert(atTimeout.includes("buffered-osc"));
    assert(!atTimeout.includes("consumed-osc"));
    pty.write(lightReply.slice(-2) + "q");
    const afterReply = await pty.waitFor("key=q");
    assert(afterReply.includes("consumed-osc"));
    assert.equal(await child.exited, 0);
    console.log("Retained reader consumed the late terminator and delivered q.");
  });

  await withPty(async (pty) => {
    const probe = pty.start([fixture, "probe", "100"]);
    await pty.waitFor("theme=unknown");
    assert.equal(await probe.exited, 0);
    const successor = pty.start([fixture, "successor"]);
    await pty.waitFor("successor-ready");
    pty.write(lightReply);
    await pty.waitFor("successor=" + Buffer.from(lightReply).toString("hex"));
    assert.equal(await successor.exited, 0);
    console.log("Successor reader received the late reply after the probe exited.");
  });
}

function startVersionProgress(total, completedRuns) {
  const stream = process.stderr;
  if (!stream.isTTY || process.env.TERM === "dumb") return () => {};

  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  const clearLine = "\r\x1b[2K";
  let frame = 0;
  let visible = false;
  let animation;

  function draw() {
    const count = `${completedRuns()}/${total}`;
    const width = Math.max(0, (stream.columns || 80) - 1);
    const label = `${frames[frame]} Measuring --version (${count} runs)`;
    const line = label.length <= width ? label : `${frames[frame]} ${count}`.slice(0, width);
    if (line || visible) stream.write(clearLine + line);
    visible = Boolean(line);
    frame = (frame + 1) % frames.length;
  }

  const appearance = setTimeout(() => {
    draw();
    animation = setInterval(draw, 100).unref();
  }, 250).unref();

  return () => {
    clearTimeout(appearance);
    clearInterval(animation);
    if (visible) stream.write(clearLine);
    visible = false;
  };
}

async function measureVersion() {
  assert(existsSync(builtCli), "Run bun run build to prepare dist/esm/bin.mjs.");
  const samples = new Map([
    [null, []],
    [0, []],
    [100, []],
  ]);
  const trials = 15;
  let completed = 0;
  const operation = new AbortController();
  const stopProgress = startVersionProgress(trials * samples.size, () => completed);
  const interrupt = () => {
    stopProgress();
    operation.abort();
  };
  process.once("SIGINT", interrupt);

  try {
    for (let trial = 0; trial < trials; trial++) {
      for (const [wait, durations] of samples) {
        operation.signal.throwIfAborted();
        const preload =
          wait === null
            ? []
            : [
                "--import",
                "data:text/javascript," +
                  encodeURIComponent(
                    "import {setTimeout} from 'node:timers/promises'; await setTimeout(" +
                      wait +
                      ");",
                  ),
              ];
        await withPty(
          async (pty) => {
            const start = performance.now();
            const child = pty.start([...preload, builtCli, "--version"]);
            assert.equal(await child.exited, 0);
            durations.push(performance.now() - start);
            assert.match(stripVTControlCharacters(await pty.waitFor("ver.")), /cdx-chores ver\./);
          },
          { signal: operation.signal },
        );
        completed++;
      }
    }
  } catch (error) {
    if (!operation.signal.aborted) throw error;
    process.exitCode = 130;
    return false;
  } finally {
    stopProgress();
    process.off("SIGINT", interrupt);
  }
  for (const [wait, durations] of samples) {
    const median = durations.sort((a, b) => a - b)[Math.floor(durations.length / 2)];
    console.log(
      (wait === null ? "Built CLI" : "Preload " + wait + " ms") +
        ": median " +
        median.toFixed(1) +
        " ms (" +
        durations.length +
        " runs)",
    );
  }
  return true;
}

async function main(args) {
  if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
    console.log(
      "Usage: bun scripts/spikes/adaptive-color-research.mjs [all|pty|handoff|startup|version|palette]",
    );
    return;
  }
  const mode = args[0] ?? "all";
  assert(
    args.length <= 1 && ["all", "pty", "handoff", "startup", "version", "palette"].includes(mode),
    "Expected one of all, pty, handoff, startup, version, or palette.",
  );
  if (mode !== "palette") {
    assert(globalThis.Bun?.Terminal, "PTY checks require Bun with Bun.Terminal support.");
    const version = Bun.spawnSync([node, "--version"]);
    assert.equal(version.exitCode, 0, "Could not run the Node.js executable.");
    console.log("Child runtime: Node.js " + version.stdout.toString().trim());
  }
  if (mode === "all" || mode === "pty") {
    await checkDeadlines();
    await checkHandoff();
  }
  if (mode === "all" || mode === "handoff") await checkForegroundHandoff(withPty);
  if (mode === "all" || mode === "startup") await checkPaletteStartup(withPty, builtCli);
  if (mode === "all" || mode === "version") {
    if (!(await measureVersion())) return;
  }
  if (mode === "all" || mode === "palette") checkContrast();
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
