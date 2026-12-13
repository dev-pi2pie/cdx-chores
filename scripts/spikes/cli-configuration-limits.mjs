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
const usage = "Usage: node scripts/spikes/cli-configuration-limits.mjs [--keep-results]";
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

async function verify(keep, signal) {
  const { loadConfiguration, configurationByteLimit } = await buildLoader(signal);
  assert.equal(configurationByteLimit, maximum);
  const dir = await createRun(signal, "cli-configuration-limits");
  const owner = lstatSync(dir, { bigint: true });
  const location = relative(root, dir);
  const results = [];
  let active;
  const errors = [];
  const report = { node: process.version, results };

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
      "\nCheck six file sizes and BOM combinations with the production configuration loader.\n--keep-results saves only summary.json in the ignored playground.",
  );
} else if (args.length > 1 || (args.length === 1 && args[0] !== "--keep-results")) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const controller = new AbortController();
  for (const name of ["SIGTERM", "SIGINT"])
    process.on(name, () => controller.abort(Error("Cancelled by " + name)));
  console.log(JSON.stringify(await verify(args.length === 1, controller.signal)));
}
