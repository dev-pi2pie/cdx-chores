import { accessSync, constants, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Bundled Node callers run from a temporary directory. Compare their copies with
// the original files in the fixture directory supplied by withRunnerFixture.
export function requireSyntheticServer(
  root: string,
  home: string | undefined,
  executable: string | undefined,
  retention = false,
) {
  const source = process.env.FIXTURE_CODEX_DRIVERS;
  const explicit = retention && process.env.CDX_RETENTION_WORKER !== "1";
  const expected = join(root, explicit ? "selected-codex.mjs" : "codex-fixture.mjs");
  const original = retention ? "sdk-retention-executable.mjs" : "benchmark-app-server.mjs";
  if (
    !source ||
    process.env.CODEX_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.HOME !== process.cwd() ||
    process.env.USERPROFILE !== process.cwd() ||
    home !== join(root, "codex-home") ||
    executable !== expected ||
    !lstatSync(home).isDirectory() ||
    !lstatSync(expected).isFile() ||
    !readFileSync(expected).equals(readFileSync(join(source, original)))
  ) {
    throw new Error("Expected an isolated synthetic Codex server.");
  }
  accessSync(expected, constants.X_OK);
  return expected;
}
