// Run with Node after a clean build. All fixture changes stay in the temporary copy.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const dir = mkdtempSync(join(realpathSync(tmpdir()), "ghostty-palette-"));
const bin = join(dir, "esm/bin.mjs");
const binDir = join(dir, "bin");
const doctor = ["doctor", "--terminal-theme", "--json"];
let currentCheck = "";

function showCheck(label: string) {
  currentCheck = label;
  if (process.stderr.isTTY) {
    const width = (process.stderr.columns || 80) - 1;
    process.stderr.write("\r\x1b[2K" + label.slice(0, width));
  }
}

interface RunOptions {
  format?: "esm" | "cjs" | "bin";
  tty?: "stdout" | "stderr" | null;
  hint?: string;
  supplied?: "light";
  status?: number;
  fixedConfig?: boolean;
  stallWorker?: boolean;
}

function run(
  args: string[],
  {
    format = "esm",
    tty = "stdout",
    hint = "",
    supplied,
    status = 0,
    fixedConfig = true,
    stallWorker = false,
  }: RunOptions = {},
) {
  rmSync(join(dir, "workers.json"), { force: true });
  writeFileSync(
    join(dir, "request.json"),
    JSON.stringify({ args, format, tty, supplied, bin, stallWorker }),
  );
  // A Node process named ghostty supplies the worker with a known ancestor and config.
  const result = spawnSync(
    fixedConfig ? join(binDir, "ghostty") : process.execPath,
    fixedConfig ? [] : ["invoke.mjs"],
    {
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        HOME: dir,
        XDG_CONFIG_HOME: join(dir, ".config"),
        SPIKE_NODE: process.execPath,
        TERM_PROGRAM: "ghostty",
        GHOSTTY_BIN_DIR: binDir,
        GHOSTTY_SURFACE_ID: "fixture",
        CDX_CHORES_GHOSTTY_LAUNCH_HINT: hint,
      },
      encoding: "utf8",
      input: fixedConfig
        ? 'require("node:child_process").execFileSync(process.env.SPIKE_NODE, ["invoke.mjs"], { stdio: "inherit" })'
        : undefined,
      timeout: 5000,
    },
  );
  if (result.error) throw result.error;
  assert.equal(result.status, status, result.stderr);
  return {
    stdout: result.stdout,
    stderr: result.stderr,
    workers: JSON.parse(readFileSync(join(dir, "workers.json"), "utf8")),
  };
}

try {
  showCheck("Preparing the Ghostty fixture");
  assert.ok(["darwin", "linux"].includes(process.platform), "Run on a supported Ghostty platform.");
  for (const format of ["esm", "cjs"] as const) {
    cpSync(join(repo, "dist", format), join(dir, format), { recursive: true });
  }
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));
  assert.equal(existsSync(join(dir, "esm/ghostty-lookup.mjs")), false, "Expected a clean build");
  cpSync(new URL("./ghostty-fixture-cli.mjs", import.meta.url), join(dir, "invoke.mjs"));
  mkdirSync(binDir);
  cpSync(process.execPath, join(binDir, "ghostty"));
  const configDir = join(dir, ".config/ghostty");
  mkdirSync(configDir, { recursive: true });

  showCheck("Checking CLI help and version");
  for (const arg of ["--help", "--version"]) {
    const result = spawnSync(process.execPath, [bin, arg], { encoding: "utf8", cwd: dir });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.trim());
  }

  for (const [theme, background] of [
    ["light", "#ffffff"],
    ["dark", "#000000"],
  ] as const) {
    showCheck(`Checking built Doctor with ${theme} config`);
    writeFileSync(join(configDir, "config"), `background = ${background}\n`);
    const result = run(doctor, { format: "bin" });
    const report = JSON.parse(result.stdout);
    assert.equal(report.theme, theme);
    assert.equal(report.source, "Ghostty config");
    assert.deepEqual(report.palette, { theme, origin: "ghostty-configuration" });
    assert.deepEqual(result.workers, [{ replies: [theme], code: 0, signal: null }]);
  }
  writeFileSync(join(configDir, "config"), "background = #ffffff\n");

  for (const format of ["esm", "cjs"] as const) {
    showCheck(`Checking the ${format.toUpperCase()} worker`);
    const result = run(doctor, { format, tty: "stderr", fixedConfig: false });
    assert.deepEqual(JSON.parse(result.stdout).palette, { theme: "dark", origin: "fallback" });
    assert.deepEqual(result.workers, [{ replies: [null], code: 0, signal: null }], format);
    const light = run(doctor, { format });
    const report = JSON.parse(light.stdout);
    assert.equal(report.theme, "light");
    assert.equal(report.source, "Ghostty config");
    assert.deepEqual(report.palette, { theme: "light", origin: "ghostty-configuration" });
    assert.deepEqual(light.workers, [{ replies: ["light"], code: 0, signal: null }], format);
  }

  showCheck("Checking palette routing");
  const lightBadge = run(["--version"], { format: "bin" });
  assert.ok(lightBadge.stdout.includes("\x1b[48;2;244;248;252m"));
  assert.deepEqual(lightBadge.workers, [{ replies: ["light"], code: 0, signal: null }]);

  writeFileSync(join(configDir, "config"), "background = #000000\n");
  const normalExit = [{ replies: ["dark"], code: 0, signal: null }];
  assert.deepEqual(run(["--version"]).workers, normalExit);
  assert.deepEqual(run(["--version", "--color-theme=light"]).workers, []);
  assert.deepEqual(run(["--no-color", "--version"]).workers, []);
  assert.deepEqual(run(["--version"], { tty: null }).workers, []);
  const version = run(["--version"], { supplied: "light" });
  assert.ok(version.stdout.includes("\x1b[48;2;244;248;252m"));
  assert.deepEqual(version.workers, []);

  const error = run(["unknown-command"], { tty: "stderr", status: 1 });
  assert.deepEqual(error.workers, normalExit);
  assert.ok(error.stderr.includes("\x1b["));
  assert.equal(error.stdout, "");
  const inspected = run(["--no-color", ...doctor], { supplied: "light", tty: "stderr" });
  assert.deepEqual(inspected.workers, normalExit);
  const supplied = JSON.parse(inspected.stdout);
  assert.equal(supplied.theme, "dark");
  assert.equal(supplied.source, "Ghostty config");
  assert.deepEqual(supplied.palette, { theme: "light", origin: "detected" });

  for (const hint of ["light", "dark"]) {
    showCheck(`Checking the ${hint} launch hint`);
    const opposite = hint === "light" ? "dark" : "light";
    const auto = run([...doctor, "--color-theme=auto"], { hint });
    assert.deepEqual(auto.workers, []);
    const report = JSON.parse(auto.stdout);
    assert.equal(report.theme, hint);
    assert.equal(report.source, "Ghostty launch hint");
    assert.deepEqual(report.palette, { theme: hint, origin: "ghostty-launch-hint" });
    const forced = JSON.parse(run([...doctor, "--color-theme=" + opposite], { hint }).stdout);
    assert.equal(forced.theme, hint);
    assert.deepEqual(forced.palette, { theme: opposite, origin: "explicit" });
  }

  showCheck("Checking stalled-worker cleanup");
  const timedOut = run(doctor, { stallWorker: true });
  assert.deepEqual(JSON.parse(timedOut.stdout).palette, { theme: "dark", origin: "fallback" });
  assert.deepEqual(timedOut.workers, [{ replies: [], code: null, signal: "SIGKILL" }]);
  if (process.stderr.isTTY) process.stderr.write("\r\x1b[2K");
  console.log(
    "Built Doctor Light/Dark from Ghostty config, ESM/CJS worker, palette routing and timeout cleanup passed.",
  );
} catch (error) {
  if (process.stderr.isTTY) process.stderr.write("\r\x1b[2K");
  console.error(`Failed: ${currentCheck}`);
  throw error;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
