import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { EMBEDDED_PACKAGE_VERSION } from "../../src/cli/program/version-embedded";
import { withTempFixtureDir } from "../helpers/cli-test-utils";
import { expectSuccess, REPO_ROOT, runCommand } from "./fixtures";

describe("embedded version sync", () => {
  test("embedded CLI version matches package.json", () => {
    const packageJson = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
      version?: string;
    };
    const packageVersion = packageJson.version;

    expect(typeof packageVersion).toBe("string");
    expect(EMBEDDED_PACKAGE_VERSION).toBe(packageVersion as string);
  });

  test("the guide follows the publishing tag or the conventional local tag", async () => {
    await withTempFixtureDir("guide-tag", async (cwd) => {
      const script = "scripts/generate-embedded-version.mjs";
      mkdirSync(join(cwd, "scripts"));
      copyFileSync(join(REPO_ROOT, script), join(cwd, script));
      writeFileSync(join(cwd, "package.json"), JSON.stringify({ version: "1.2.3" }));
      for (const tag of ["1.2.3", "release-1.2.3", ""]) {
        const env = { PATH: process.env.PATH, CDX_CHORES_RELEASE_TAG: tag };
        expectSuccess(runCommand("node", [script], { cwd, env }));
        const source = readFileSync(join(cwd, "src/cli/program/version-embedded.ts"), "utf8");
        expect(source).toContain(`EMBEDDED_RELEASE_TAG = "${tag || "v1.2.3"}"`);
      }
    });
  });

  test("build generates the embedded version before bundling and the schema afterward", () => {
    const packageJson = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
      scripts?: { build?: string };
    };
    const steps = packageJson.scripts?.build?.split(/\s*&&\s*/) ?? [];
    const version = steps.indexOf("node scripts/generate-embedded-version.mjs");
    const bundle = steps.indexOf("tsdown");
    const schema = steps.indexOf("node scripts/generate-config-schema.mjs");
    expect(version).toBeGreaterThanOrEqual(0);
    expect(bundle).toBeGreaterThan(version);
    expect(schema).toBeGreaterThan(bundle);
  });
});
