import { appendFileSync, lstatSync, readFileSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

// Install before the CLI imports the SDK or app-server transport. Record even
// rejected attempts so a swallowed launch failure cannot look like no launch.
const root = process.cwd();
const home = join(root, "codex-home");
const expected = join(root, "codex-fixture.mjs");
const original = readFileSync(new URL("./benchmark-app-server.mjs", import.meta.url));
const childProcess = createRequire(import.meta.url)("node:child_process");
const spawn = childProcess.spawn;
childProcess.spawn = (executable, args, options) => {
  appendFileSync(join(home, "events.jsonl"), '{"method":"guard/spawn"}\n');
  const env = options?.env;
  if (
    executable !== expected ||
    args?.[0] !== "app-server" ||
    env?.CDX_CHORES_CODEX_PATH !== expected ||
    env.HOME !== root ||
    env.USERPROFILE !== root ||
    env.CODEX_HOME !== home ||
    env.CODEX_API_KEY ||
    env.OPENAI_API_KEY ||
    !lstatSync(home).isDirectory() ||
    !lstatSync(expected).isFile() ||
    !readFileSync(expected).equals(original)
  ) {
    throw Error("Refusing to launch outside the synthetic benchmark fixture");
  }
  return spawn(executable, args, options);
};
syncBuiltinESMExports();
