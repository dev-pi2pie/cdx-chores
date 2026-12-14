import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import {
  EMBEDDED_PACKAGE_VERSION,
  EMBEDDED_RELEASE_TAG,
} from "../../src/cli/program/version-embedded";
import { REPO_ROOT } from "./fixtures";

describe("embedded version sync", () => {
  test("embedded CLI version matches package.json", () => {
    const packageJson = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
      version?: string;
    };
    const packageVersion = packageJson.version;

    expect(typeof packageVersion).toBe("string");
    expect(EMBEDDED_PACKAGE_VERSION).toBe(packageVersion as string);
    expect([packageVersion, `v${packageVersion}`]).toContain(EMBEDDED_RELEASE_TAG);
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
