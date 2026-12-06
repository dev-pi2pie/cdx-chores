// Run with Node after building. Exercise the shipped helper before substituting fixtures.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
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
const worker = join(dir, "esm/ghostty-lookup.mjs");
const doctor = ["doctor", "--terminal-theme", "--json"];

// Observe the actual child and its IPC reply, even when fallback is expected.
// A missing worker can produce the same Doctor report but cannot send a reply.
const invoke = `
  import { subscribe } from "node:diagnostics_channel";
  import { writeFileSync } from "node:fs";
  import { createRequire } from "node:module";
  const { args, format, tty, supplied, worker } = JSON.parse(process.argv[1]);
  const workers = [];
  subscribe("child_process", ({process: child}) => {
    child.once("spawn", () => {
      if (!child.spawnargs.includes(worker)) return;
      const trace = { replies: [] };
      workers.push(trace);
      child.ref();
      child.on("message", message => trace.replies.push(message));
      child.once("exit", (code, signal) => Object.assign(trace, {code, signal}));
    });
  });
  process.once("beforeExit", () => writeFileSync("workers.json", JSON.stringify(workers)));
  if (tty) {
    process[tty].isTTY = true;
    process[tty].getColorDepth = () => 24;
  }
  const {runCli} = format === "cjs"
    ? createRequire(import.meta.url)("./cjs/index.cjs")
    : await import("./esm/index.mjs");
  await runCli(["node", "cli", ...args], {terminalTheme: supplied});
`;

interface RunOptions {
  format?: "esm" | "cjs";
  tty?: "stdout" | "stderr" | null;
  hint?: string;
  supplied?: "light";
  status?: number;
}

function run(
  args: string[],
  { format = "esm", tty = "stdout", hint = "", supplied, status = 0 }: RunOptions = {},
) {
  rmSync(join(dir, "workers.json"), { force: true });
  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", invoke, JSON.stringify({ args, format, tty, supplied, worker })],
    {
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        TERM_PROGRAM: "ghostty",
        GHOSTTY_BIN_DIR: join(dir, "absent"),
        GHOSTTY_SURFACE_ID: "fixture",
        CDX_CHORES_GHOSTTY_LAUNCH_HINT: hint,
      },
      encoding: "utf8",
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
  assert.ok(["darwin", "linux"].includes(process.platform), "Run on a supported Ghostty platform.");
  for (const format of ["esm", "cjs"] as const) {
    cpSync(join(repo, "dist", format), join(dir, format), { recursive: true });
  }
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));

  for (const format of ["esm", "cjs"] as const) {
    const result = run(doctor, { format, tty: "stderr" });
    assert.deepEqual(JSON.parse(result.stdout).palette, { theme: "dark", origin: "fallback" });
    assert.deepEqual(result.workers, [{ replies: [null], code: 0, signal: null }], format);
  }

  writeFileSync(worker, 'process.send("dark");');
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
  assert.match(error.stderr, /\x1b\[/u);
  assert.equal(error.stdout, "");
  const inspected = run(["--no-color", ...doctor], { supplied: "light", tty: "stderr" });
  assert.deepEqual(inspected.workers, normalExit);
  const supplied = JSON.parse(inspected.stdout);
  assert.equal(supplied.theme, "dark");
  assert.equal(supplied.source, "Ghostty config");
  assert.deepEqual(supplied.palette, { theme: "light", origin: "detected" });

  for (const hint of ["light", "dark"]) {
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

  writeFileSync(worker, "Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);");
  const timedOut = run(doctor);
  assert.deepEqual(JSON.parse(timedOut.stdout).palette, { theme: "dark", origin: "fallback" });
  assert.deepEqual(timedOut.workers, [{ replies: [], code: null, signal: "SIGKILL" }]);
  console.log(
    "Shipped ESM/CJS helper, palette routing, stream eligibility and timeout cleanup passed.",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
