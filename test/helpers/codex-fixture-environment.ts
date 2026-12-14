import { chmod, copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { copyNativeCache, nativeCacheParts } from "../../scripts/testing/execution/native-cache";
import { REPO_ROOT } from "./cli-test-utils";
import { requireNativePrerequisites } from "./native-prerequisites";

export const codexGuard = join(import.meta.dir, "fixtures/codex-guard.mjs");

export async function createCodexFixtureEnvironment(root: string) {
  const home = join(root, "home");
  const codexHome = join(home, ".codex");
  const executable = join(root, "codex-fixture.mjs");
  await mkdir(codexHome, { recursive: true });
  await writeFile(join(codexHome, "auth.json"), "{}");
  await copyFile(join(import.meta.dir, "fixtures/codex-fixture.mjs"), executable);
  await chmod(executable, 0o755);
  return {
    PATH: process.env.PATH,
    HOME: home,
    USERPROFILE: home,
    CODEX_HOME: codexHome,
    CDX_CHORES_CODEX_PATH: executable,
  };
}

// The general CLI helper overlays process.env. Pass this child only its fixture environment.
export async function runCodexCli(
  root: string,
  args: string[],
  fixture: { response: object; promptPath?: string; extension?: "excel" | "sqlite" },
) {
  const env = await createCodexFixtureEnvironment(root);
  if (fixture.extension) {
    const { version, platform } = await requireNativePrerequisites(fixture.extension);
    await copyNativeCache(process.env.HOME, env.HOME, nativeCacheParts(version, platform), [
      fixture.extension === "sqlite" ? "sqlite_scanner" : "excel",
    ]);
  }
  await writeFile(
    join(root, "response.json"),
    JSON.stringify({ response: fixture.response, promptPath: fixture.promptPath }),
  );
  const child = Bun.spawnSync({
    cmd: [
      process.execPath,
      "--no-env-file",
      "--preload",
      codexGuard,
      join(REPO_ROOT, "src/bin.ts"),
      ...args,
    ],
    cwd: REPO_ROOT,
    env,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: child.exitCode,
    stdout: child.stdout.toString(),
    stderr: child.stderr.toString(),
  };
}
