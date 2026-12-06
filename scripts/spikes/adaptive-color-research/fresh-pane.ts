// Use a disposable Ghostty or iTerm2 pane with a fixed theme, or a Rex block
// with a declared scheme. Pass the independently confirmed Light/Dark value:
// node fresh-pane.ts light|dark [--color-theme=auto]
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
assert.equal(process.env.NO_COLOR, undefined, "Run in a shell with color enabled.");
function expectedSource() {
  if (process.env.TERM_PROGRAM === "ghostty") {
    assert.equal(process.env.CDX_CHORES_GHOSTTY_LAUNCH_HINT, undefined);
    return { source: "Ghostty config", origin: "ghostty-configuration" };
  }
  if (process.env.TERM_PROGRAM === "iTerm.app")
    return { source: "iTerm2 profile", origin: "iterm2-profile" };
  assert.ok(process.env.REX_BLOCK && process.env.REX_SERVER, "Use a Ghostty, iTerm2 or Rex pane.");
  return { source: "Rex block", origin: "detected" };
}

const { source, origin } = expectedSource();
const cli = fileURLToPath(new URL("../../../dist/esm/bin.mjs", import.meta.url));
const tap = fileURLToPath(new URL("./ghostty-output-tap.cjs", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "fresh-pane-"));
const mode = () => execFileSync("stty", ["-g"], { stdio: [0, "pipe", 2], encoding: "utf8" });
const baseline = mode();
const themeName = theme === "light" ? "Light" : "Dark";
const opposite = theme === "light" ? "dark" : "light";
const oppositeName = theme === "light" ? "Dark" : "Light";
const expected = {
  theme,
  backgroundColor: null,
  source,
  reason: null,
  palette: { theme, origin },
};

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

function redirected(command: string[], env = process.env) {
  return execFileSync(process.execPath, [cli, ...command], {
    stdio: [0, "pipe", 2],
    encoding: "utf8",
    timeout: 5000,
    env,
  });
}

try {
  const doctor = ["doctor", "--terminal-theme"];
  const json = [...doctor, "--json"];
  function checkText(text: string, palette: string) {
    const rows = stripVTControlCharacters(text).trim().split(/\r?\n/u);
    assert.deepEqual(
      rows.map((row) => row.trim().replace(/\s+/gu, " ")),
      [`Terminal theme ${themeName} (${expected.source})`, `Palette ${palette}`],
    );
  }
  checkText(styled("doctor", doctor), `${themeName} (auto)`);
  checkText(redirected([...flags, ...doctor]), `${themeName} (auto)`);
  checkText(redirected([`--color-theme=${opposite}`, ...doctor]), `${oppositeName} (explicit)`);
  assert.deepEqual(JSON.parse(styled("doctor-json", json)), expected);
  const explicit = JSON.parse(redirected([`--color-theme=${opposite}`, ...json]));
  assert.deepEqual(explicit, { ...expected, palette: { theme: opposite, origin: "explicit" } });
  if (source === "Ghostty config") {
    const hinted = JSON.parse(
      redirected([...flags, ...json], { ...process.env, CDX_CHORES_GHOSTTY_LAUNCH_HINT: opposite }),
    );
    assert.deepEqual(hinted, {
      ...expected,
      theme: opposite,
      source: "Ghostty launch hint",
      palette: { theme: opposite, origin: "ghostty-launch-hint" },
    });
  }
  const depth = process.stdout.getColorDepth();
  const lightBadge =
    depth >= 24 ? "\x1b[48;2;244;248;252m" : depth >= 8 ? "\x1b[48;5;255m" : "\x1b[7m";
  assert.ok(styled("badge", ["--version"]).includes(theme === "light" ? lightBadge : "\x1b[40m"));
  assert.ok(
    styled("diagnostic", ["doctor", "--unknown"], 1).includes(
      theme === "light" ? "\x1b[30merror:" : "\x1b[97merror:",
    ),
  );
  await queue(
    "doctor",
    "Type ab without pressing Return. Doctor will run after the keys are queued.",
  );
  assert.deepEqual(JSON.parse(redirected([...flags, ...json])), expected);
  assert.equal(mode(), baseline);
  console.log("Doctor exited. Type c and press Return.");
  if (control) writeFileSync(join(control, "successor"), "");
  const bytes = Buffer.alloc(256);
  assert.equal(bytes.subarray(0, readSync(0, bytes)).toString(), "abc\n");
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
