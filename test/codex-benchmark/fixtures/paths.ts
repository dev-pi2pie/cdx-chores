import { join } from "node:path";

// Node bundles run in scratch. Resolve their originals from the checkout at build time.
declare const BUNDLED_CODEX_FIXTURES: string;
export const fixtureDirectory =
  typeof BUNDLED_CODEX_FIXTURES === "string" ? BUNDLED_CODEX_FIXTURES : import.meta.dirname;
export const installedCodex = join(fixtureDirectory, "../../..", "node_modules", ".bin", "codex");
