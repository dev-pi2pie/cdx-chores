// Loaded in the fixture caller before the SDK imports node:child_process.
import { lstatSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

// Derive the expected executable independently of the override passed to the SDK.
const home = process.env.HOME;
const recorder = join(home, "..", "codex-recorder.cjs");
const codexHome = join(home, ".codex");
if (
  home !== join(process.cwd(), "..", "home") ||
  process.env.USERPROFILE !== home ||
  process.env.CODEX_HOME !== codexHome ||
  process.env.CODEX_API_KEY ||
  process.env.OPENAI_API_KEY ||
  !lstatSync(recorder).isFile()
)
  throw new Error("Expected an isolated SDK recorder environment.");
const timeouts = new WeakMap();
const timeout = AbortSignal.timeout.bind(AbortSignal);
AbortSignal.timeout = (ms) => {
  const signal = timeout(ms);
  timeouts.set(signal, ms);
  return signal;
};

function check(executable, env) {
  if (
    executable !== recorder ||
    !lstatSync(recorder).isFile() ||
    env.HOME !== home ||
    env.CODEX_HOME !== codexHome ||
    env.CODEX_API_KEY ||
    env.OPENAI_API_KEY
  ) {
    throw new Error("Refusing a launch outside the synthetic SDK recorder.");
  }
}

const childProcess = createRequire(import.meta.url)("node:child_process");
const execFile = childProcess.execFile;
const spawn = childProcess.spawn;
childProcess.execFile = (executable, args, options, callback) => {
  check(executable, options?.env ?? process.env);
  return execFile(executable, args, options, callback);
};
childProcess.spawn = (executable, args, options) => {
  const env = options?.env ?? process.env;
  check(executable, env);
  const timeoutMs = timeouts.get(options?.signal) ?? null;
  return spawn(executable, args, {
    ...options,
    env: { ...env, FIXTURE_SDK_TIMEOUT: JSON.stringify(timeoutMs) },
  });
};
syncBuiltinESMExports();
Reflect.set(childProcess.spawn, "sdkRecorderGuard", true);
