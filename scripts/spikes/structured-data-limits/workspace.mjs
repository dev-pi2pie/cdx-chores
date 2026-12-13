import {
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  rmdirSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { runChild } from "./process.mjs";

const root = realpathSync(fileURLToPath(new URL("../../../", import.meta.url)));

export function checkDirectory(path, owner) {
  const current = lstatSync(path, { bigint: true });
  if (
    !current.isDirectory() ||
    current.dev !== owner.dev ||
    current.ino !== owner.ino ||
    realpathSync(path) !== path
  )
    throw Error("Workspace ownership changed. Inspect " + relative(root, path));
}

export async function createRun(signal, name = "structured-data-limits") {
  if (!/^[a-z0-9-]+$/.test(name)) throw Error("Invalid spike directory name");
  let parent = root;
  for (const part of ["examples", "playground", ".tmp-smoke", name]) {
    parent = join(parent, part);
    mkdirSync(parent, { recursive: true });
    if (!lstatSync(parent).isDirectory() || realpathSync(parent) !== parent)
      throw Error("Expected a regular playground directory.");
  }
  const parentOwner = lstatSync(parent, { bigint: true });
  await runChild(
    "git",
    ["check-ignore", "--quiet", "--", join(parent, "run-example", "summary.json")],
    { cwd: root, timeout: 5000, signal },
  );
  checkDirectory(parent, parentOwner);
  return mkdtempSync(join(parent, "run-"));
}

// Only the generated bundle and summary belong to this run.
export async function withBundle(keepResults, verify, signal) {
  const dir = await createRun(signal);
  const owner = lstatSync(dir, { bigint: true });
  const bundle = join(dir, "parser.mjs");
  const summary = join(dir, "summary.json");
  const checkOwner = () => checkDirectory(dir, owner);
  let retained = false;
  let created;
  let report;
  const errors = [];
  try {
    checkOwner();
    await runChild(
      "bun",
      [
        "build",
        "--target=node",
        "--format=esm",
        "src/structured-data/index.ts",
        "--outfile",
        bundle,
      ],
      {
        cwd: root,
        signal,
      },
    );
    checkOwner();
    report = await verify(bundle);
    signal?.throwIfAborted();
    if (keepResults) {
      checkOwner();
      const fd = openSync(summary, "wx");
      try {
        created = fstatSync(fd);
        writeFileSync(fd, JSON.stringify(report, null, 2) + "\n");
      } finally {
        closeSync(fd);
      }
      retained = true;
    }
  } catch (error) {
    errors.push(error);
  }

  try {
    checkOwner();
    rmSync(bundle, { force: true });
    if (!retained) {
      if (created) {
        const current = lstatSync(summary);
        if (current.dev === created.dev && current.ino === created.ino) rmSync(summary);
      }
      rmdirSync(dir);
    }
  } catch (error) {
    errors.push(error);
  }
  if (errors.length > 1)
    throw new AggregateError(errors, "Verification and cleanup failed in " + relative(root, dir));
  if (errors.length) throw errors[0];
  if (retained) console.error("Saved " + relative(root, summary));
  return report;
}
