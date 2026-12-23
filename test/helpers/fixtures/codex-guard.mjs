import { accessSync, constants, lstatSync, readFileSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

const home = process.env.HOME;
const expected = join(home, "..", "codex-fixture.mjs");
const original = readFileSync(new URL("./codex-fixture.mjs", import.meta.url));
function check(executable, env) {
  if (
    executable !== expected ||
    !lstatSync(expected).isFile() ||
    !readFileSync(expected).equals(original) ||
    env.HOME !== home ||
    env.USERPROFILE !== home ||
    (!env.CDX_TEST_ENV_MARKER && env.CODEX_HOME !== join(home, ".codex")) ||
    env.CODEX_API_KEY ||
    env.OPENAI_API_KEY
  )
    throw new Error("Expected the isolated synthetic Codex executable.");
  accessSync(expected, constants.X_OK);
}
check(process.env.CDX_CHORES_CODEX_PATH, process.env);

// Check the actual SDK and discovery launches even if the adapter drops the override.
const childProcess = createRequire(import.meta.url)("node:child_process");
const execFile = childProcess.execFile;
const spawn = childProcess.spawn;
childProcess.execFile = (executable, args, options, callback) => {
  check(executable, options?.env ?? process.env);
  return execFile(executable, args, options, callback);
};
childProcess.spawn = (executable, args, options) => {
  check(executable, options?.env ?? process.env);
  return spawn(executable, args, options);
};
syncBuiltinESMExports();
Reflect.set(childProcess.spawn, "codexFixtureGuard", true);
