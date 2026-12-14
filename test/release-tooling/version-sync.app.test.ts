import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { EMBEDDED_PACKAGE_VERSION } from "../../src/cli/program/version-embedded";
import { REPO_ROOT } from "./fixtures";

describe("embedded version sync", () => {
  test("embedded CLI version matches package.json", () => {
    const packageJson = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
      version?: string;
    };
    const packageVersion = packageJson.version;

    expect(typeof packageVersion).toBe("string");
    expect(EMBEDDED_PACKAGE_VERSION).toBe(packageVersion as string);
  });

  test("build generates the embedded version before bundling and the schema afterward", () => {
    const packageJson = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
      scripts?: { build?: string };
    };
    expect(packageJson.scripts?.build?.split(/\s*&&\s*/)).toEqual([
      "node scripts/generate-embedded-version.mjs",
      "tsdown",
      "node scripts/generate-config-schema.mjs",
    ]);
  });
});
