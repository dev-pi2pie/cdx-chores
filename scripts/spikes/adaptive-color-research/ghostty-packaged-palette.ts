// Run with Node after building the CLI. The disposable worker stands in for Ghostty.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "ghostty-palette-"));
const worker = join(dir, "esm/ghostty-lookup.mjs");
const marker = join(dir, "started");
const doctor = ["doctor", "--terminal-theme", "--json"];

function run(args: string[], hint = "", supplied?: "light") {
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
    import {runCli} from "./esm/index.mjs";
    process.stdout.isTTY = true;
    process.stdout.getColorDepth = () => 24;
    await runCli(["node", "cli", ...${JSON.stringify(args)}], ${JSON.stringify({ terminalTheme: supplied })});
  `,
    ],
    {
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        TERM_PROGRAM: "ghostty",
        GHOSTTY_BIN_DIR: "/unused",
        GHOSTTY_SURFACE_ID: "fixture",
        CDX_CHORES_GHOSTTY_LAUNCH_HINT: hint,
      },
      encoding: "utf8",
      timeout: 4000,
    },
  );
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

try {
  assert.ok(["darwin", "linux"].includes(process.platform), "Run on a supported Ghostty platform.");
  cpSync(join(repo, "dist/esm"), join(dir, "esm"), { recursive: true });
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));
  writeFileSync(
    worker,
    'import {writeFileSync} from "node:fs"; writeFileSync("started", ""); process.send("dark");',
  );
  assert.ok(run(["--version"], "", "light").includes("\x1b[48;2;244;248;252m"));
  assert.equal(existsSync(marker), false);
  const supplied = JSON.parse(run(doctor, "", "light"));
  assert.equal(supplied.theme, "dark");
  assert.equal(supplied.source, "Ghostty config");
  assert.deepEqual(supplied.palette, { theme: "light", origin: "detected" });
  for (const hint of ["light", "dark"]) {
    const opposite = hint === "light" ? "dark" : "light";
    const auto = JSON.parse(run([...doctor, "--color-theme=auto"], hint));
    assert.equal(auto.theme, hint);
    assert.equal(auto.source, "Ghostty launch hint");
    assert.deepEqual(auto.palette, { theme: hint, origin: "ghostty-launch-hint" });
    const forced = JSON.parse(run([...doctor, "--color-theme=" + opposite], hint));
    assert.equal(forced.theme, hint);
    assert.deepEqual(forced.palette, { theme: opposite, origin: "explicit" });
  }
  rmSync(marker);
  writeFileSync(
    worker,
    'import {writeFileSync} from "node:fs"; writeFileSync("started", ""); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);',
  );
  assert.deepEqual(JSON.parse(run(doctor)).palette, { theme: "dark", origin: "fallback" });
  assert.ok(existsSync(marker), "The stalled worker must have started.");
  console.log("Ghostty palette overrides and packaged worker timeout passed.");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
