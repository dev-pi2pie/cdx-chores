// In the first pane of a disposable fixed-theme launch, run:
// node ghostty-fixed-palette.ts light|dark [--color-theme=auto]
// An optional final control directory lets a fixture acknowledge each key queue.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

const [theme, ...args] = process.argv.slice(2);
assert.ok(theme === "light" || theme === "dark", "Pass light or dark for the expected palette.");
const flags = args[0] === "--color-theme=auto" ? [args.shift()!] : [];
const [control] = args;
assert.ok(args.length <= 1 && process.stdin.isTTY && process.stdout.isTTY);
assert.equal(process.env.TERM_PROGRAM, "ghostty");
assert.equal(process.env.CDX_CHORES_GHOSTTY_LAUNCH_HINT, undefined);
const cli = fileURLToPath(new URL("../../../dist/esm/bin.mjs", import.meta.url));
const tap = fileURLToPath(new URL("./ghostty-output-tap.cjs", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "ghostty-palette-"));
const mode = () => execFileSync("stty", ["-g"], { stdio: [0, "pipe", 2], encoding: "utf8" });
const baseline = mode();

async function queue(stage: string, instruction: string) {
  console.log(instruction);
  if (!control) return wait(4500);
  writeFileSync(join(control, stage + "-ready"), "");
  const end = Date.now() + 15000;
  while (!existsSync(join(control, stage + "-queued"))) {
    assert.ok(Date.now() < end, "Timed out at " + stage);
    await wait(20);
  }
}

function styled(label: string, command: string[], exitCode = 0) {
  const output = control ? join(control, label + ".out") : join(scratch, label);
  const result = spawnSync(process.execPath, ["--require", tap, cli, ...flags, ...command], {
    stdio: "inherit",
    timeout: 45000,
    env: { ...process.env, GHOSTTY_SPIKE_OUTPUT: output },
  });
  assert.equal(result.status, exitCode, result.error?.message ?? label);
  return readFileSync(output, "utf8");
}

try {
  await queue(
    "doctor",
    "Type ab without pressing Return. Doctor will run after the keys are queued.",
  );
  const json = execFileSync(
    process.execPath,
    [cli, ...flags, "doctor", "--terminal-theme", "--json"],
    { stdio: [0, "pipe", 2], encoding: "utf8" },
  );
  assert.deepEqual(JSON.parse(json), {
    theme: "unknown",
    backgroundColor: null,
    source: null,
    reason: "Background unavailable",
    palette: { theme, origin: "ghostty-configuration" },
  });
  assert.equal(mode(), baseline);
  console.log("Doctor exited. Type c and press Return.");
  if (control) writeFileSync(join(control, "successor"), "");
  const bytes = Buffer.alloc(256);
  assert.equal(bytes.subarray(0, readSync(0, bytes)).toString(), "abc\n");
  const text = stripVTControlCharacters(styled("doctor", ["doctor", "--terminal-theme"]));
  assert.match(text, /Terminal theme\s+Unknown/u);
  assert.ok(text.includes((theme === "light" ? "Light" : "Dark") + " (Ghostty configuration)"));
  assert.ok(
    styled("badge", ["--version"]).includes(
      theme === "light" ? "\x1b[48;2;244;248;252m" : "\x1b[40m",
    ),
  );
  assert.ok(
    styled("diagnostic", ["doctor", "--unknown"], 1).includes(
      theme === "light" ? "\x1b[30merror:" : "\x1b[97merror:",
    ),
  );
  await queue(
    "menu",
    "Press Down once now. When the menu opens, press Return to enter Data, then Escape to exit.",
  );
  const menu = styled("menu", []);
  assert.ok(menu.includes(theme === "light" ? "\x1b[30m" : "\x1b[36m"));
  assert.ok(
    stripVTControlCharacters(menu).includes("Choose a data command"),
    "Expected Data after one queued Down",
  );
  assert.equal(mode(), baseline);
  console.log(
    "Passed Doctor text and JSON, badge, diagnostic, menu, queued line and terminal settings.",
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
