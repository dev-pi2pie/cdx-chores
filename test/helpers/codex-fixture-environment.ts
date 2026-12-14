import { chmod, copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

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
