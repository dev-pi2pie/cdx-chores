import assert from "node:assert/strict";
import {
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { runChild } from "./structured-data-limits/process.mjs";
import { checkDirectory, createRun } from "./structured-data-limits/workspace.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const usage =
  "Usage: node scripts/spikes/cli-configuration-limits.mjs [--startup] [--keep-results]";
const maximum = 1_048_576;

// Capture the private build in memory. No child can own the run's fixture or report.
async function buildLoader(signal) {
  const bundle = await runChild(
    "bun",
    ["build", "src/cli/configuration/loader.ts", "--target=node", "--format=esm"],
    {
      cwd: root,
      signal,
      capture: true,
      maxOutputBytes: 128 * 1024,
    },
  );
  return import("data:text/javascript;base64," + Buffer.from(bundle).toString("base64"));
}

async function measureStartup(dir, signal, checkFixture) {
  const cli = join(root, "dist/esm/bin.mjs");
  const home = join(dir, "home");
  const env = { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: join(home, ".config") };
  // Append one private measurement line after Doctor drains stdout. Both modes
  // pay the same preload cost. maxRSS measures this child, including startup.
  const prelude = `import { writeSync } from "node:fs";
    process.once("exit", () => writeSync(1, "\\n" + process.resourceUsage().maxRSS));`;
  const preload = "data:text/javascript," + encodeURIComponent(prelude);
  const results = [];
  for (let pair = 0; pair < 4; pair++) {
    for (const disabled of pair % 2 ? [true, false] : [false, true]) {
      signal.throwIfAborted();
      checkFixture();
      const flags = disabled ? ["--no-config"] : [];
      const started = performance.now();
      const output = await runChild(
        process.execPath,
        ["--import", preload, cli, ...flags, "doctor", "config", "--json"],
        { cwd: dir, env, signal, capture: true },
      );
      const elapsedMs = performance.now() - started;
      const split = output.lastIndexOf("\n");
      assert.ok(split > 0);
      const peakRssKiB = Number(output.slice(split + 1));
      assert.ok(Number.isSafeInteger(peakRssKiB) && peakRssKiB > 0);
      const { configuration } = JSON.parse(output.slice(0, split));
      const mode = disabled ? "disabled" : "automatic";
      assert.equal(configuration.mode, mode);
      assert.equal(configuration.status, "healthy");
      const theme = configuration.sections.cli.effective["color-theme"];
      assert.equal(theme.source, disabled ? "default" : "project");
      assert.equal(theme.value, disabled ? "auto" : "light");
      results.push({ mode, elapsedMs, peakRssKiB });
    }
  }
  return results;
}

async function verifyLimits(dir, signal, write, remove) {
  const { loadConfiguration, configurationByteLimit } = await buildLoader(signal);
  assert.equal(configurationByteLimit, maximum);
  const results = [];
  for (const bom of [false, true]) {
    for (const bytes of [maximum - 1, maximum, maximum + 1]) {
      const base = (bom ? "\ufeff" : "") + '{"cli":{"color-theme":"auto"}}';
      const data = base + " ".repeat(bytes - Buffer.byteLength(base));
      assert.equal(Buffer.byteLength(data), bytes);
      const path = write("fixture.json", data);
      const { files } = await loadConfiguration({ cwd: dir, mode: "explicit", path });
      signal.throwIfAborted();
      assert.equal(files.length, 1);
      const [file] = files;
      if (bytes > maximum) assert.deepEqual(file.failure, { code: "bytes", maximum });
      else {
        assert.equal(file.result?.ok, true);
        assert.equal(file.result.value.cli["color-theme"], "auto");
      }
      results.push({ bytes, bom, outcome: file.failure?.code ?? "loaded" });
      remove();
    }
  }
  return results;
}

async function verify(keep, startup, signal) {
  const dir = await createRun(signal, "cli-configuration-limits");
  const owner = lstatSync(dir, { bigint: true });
  const location = relative(root, dir);
  let active;
  const errors = [];
  const report = { node: process.version, platform: process.platform };

  function write(name, data) {
    signal.throwIfAborted();
    checkDirectory(dir, owner);
    const path = join(dir, name);
    const fd = openSync(path, "wx");
    try {
      active = { path, fd, created: fstatSync(fd, { bigint: true }) };
    } catch (error) {
      closeSync(fd);
      throw error;
    }
    // Keep the inode live until cleanup checks the pathname or retains the report.
    writeFileSync(fd, data);
    checkFile();
    return path;
  }

  function checkFile() {
    checkDirectory(dir, owner);
    const current = lstatSync(active.path, { bigint: true });
    if (current.dev !== active.created.dev || current.ino !== active.created.ino)
      throw Error("Run file replaced. Inspect " + location);
  }

  function remove() {
    checkFile();
    unlinkSync(active.path);
    const { fd } = active;
    active = undefined;
    closeSync(fd);
  }

  try {
    if (startup) {
      const data = '{"cli":{"color-theme":"light"}}';
      write("cdx-chores.json", data);
      report.projectBytes = Buffer.byteLength(data);
      report.results = await measureStartup(dir, signal, checkFile);
      remove();
    } else {
      report.results = await verifyLimits(dir, signal, write, remove);
    }
    signal.throwIfAborted();
    if (keep) {
      write("summary.json", JSON.stringify(report, null, 2) + "\n");
      signal.throwIfAborted();
    }
  } catch (error) {
    errors.push(error);
  }
  try {
    checkDirectory(dir, owner);
    if (keep && !errors.length) {
      checkFile();
      console.error("Saved " + join(location, "summary.json"));
    } else {
      if (active) remove();
      rmdirSync(dir);
    }
  } catch {
    errors.push(Error("Cleanup stopped. Inspect " + location));
  } finally {
    if (active) closeSync(active.fd);
  }
  if (errors.length > 1)
    throw new AggregateError(errors, "Verification and cleanup failed in " + location);
  if (errors.length) throw errors[0];
  return report;
}

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--help") {
  console.log(
    usage +
      "\nCheck six file sizes and BOM combinations with the production configuration loader.\n--startup compares packaged Doctor startup with and without project settings after bun run build.\n--keep-results saves only summary.json in the ignored playground.",
  );
} else if (
  new Set(args).size !== args.length ||
  args.some((arg) => !["--keep-results", "--startup"].includes(arg))
) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const controller = new AbortController();
  for (const name of ["SIGTERM", "SIGINT"])
    process.on(name, () => controller.abort(Error("Cancelled by " + name)));
  console.log(
    JSON.stringify(
      await verify(args.includes("--keep-results"), args.includes("--startup"), controller.signal),
    ),
  );
}
