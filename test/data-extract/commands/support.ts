import { chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { seedDuckDbWorkspaceFixture } from "../../data-sources/fixtures/duckdb";
import { seedStackedMergedBandFixture } from "../../data-sources/fixtures/stacked-merged-band";
import { seedDataExtractFixtures } from "../../data-sources/fixtures/tabular";
import {
  REPO_ROOT,
  runCli,
  toRepoRelativePath,
  withTempFixtureDir,
} from "../../helpers/cli-test-utils";

export function fixturePath(name: string): string {
  return join("test", "data-sources", "fixtures", name);
}

export {
  chmod,
  readFile,
  writeFile,
  join,
  describe,
  expect,
  test,
  seedDataExtractFixtures,
  seedDuckDbWorkspaceFixture,
  seedStackedMergedBandFixture,
  REPO_ROOT,
  runCli,
  toRepoRelativePath,
  withTempFixtureDir,
};
