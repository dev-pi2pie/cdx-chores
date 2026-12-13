import { execFileSync } from "node:child_process";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  rmdirSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("../../../", import.meta.url)));

function createRun() {
  let parent = root;
  for (const part of ["examples", "playground", ".tmp-smoke", "structured-data-limits"]) {
    parent = join(parent, part);
    mkdirSync(parent, { recursive: true });
    if (!lstatSync(parent).isDirectory() || realpathSync(parent) !== parent)
      throw Error("Expected a regular playground directory.");
  }
  execFileSync(
    "git",
    ["check-ignore", "--quiet", "--", join(parent, "run-example", "summary.json")],
    { cwd: root, timeout: 5000 },
  );
  return mkdtempSync(join(parent, "run-"));
}

// The build and all measurements use bounded synchronous child processes.
// Only the generated bundle and summary belong to this run.
export async function withBundle(keepResults, verify) {
  const dir = createRun();
  const owner = lstatSync(dir);
  const bundle = join(dir, "parser.mjs");
  const summary = join(dir, "summary.json");
  function checkOwner() {
    const current = lstatSync(dir);
    if (
      !current.isDirectory() ||
      current.dev !== owner.dev ||
      current.ino !== owner.ino ||
      realpathSync(dir) !== dir
    )
      throw Error("Workspace ownership changed. Inspect " + relative(root, dir));
  }
  let retained = false;
  try {
    execFileSync(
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
        timeout: 30000,
        killSignal: "SIGKILL",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const report = await verify(bundle);
    if (keepResults) {
      checkOwner();
      writeFileSync(summary, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
      retained = true;
      console.error("Saved " + relative(root, summary));
    }
    return report;
  } finally {
    checkOwner();
    rmSync(bundle, { force: true });
    if (!retained) rmdirSync(dir);
  }
}
