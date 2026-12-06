import { describe, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { actionDataExtract } from "../../../src/cli/actions";
import { createActionTestRuntime, expectCliError } from "../../helpers/cli-action-test-utils";
import {
  seedDuckDbWorkspaceFixture,
  seedSingleTableDuckDbFixture,
} from "../../data-sources/fixtures/duckdb";
import { seedStackedMergedBandFixture } from "../../data-sources/fixtures/stacked-merged-band";
import { seedDataExtractFixtures } from "../../data-sources/fixtures/tabular";
import {
  CaptureStream,
  REPO_ROOT,
  toRepoRelativePath,
  withTempFixtureDir,
} from "../../helpers/cli-test-utils";

export function dataQueryFixturePath(name: string): string {
  return join(REPO_ROOT, "test", "data-sources", "fixtures", name);
}

export class TtyCaptureStream extends CaptureStream {
  public isTTY = true;
}

export {
  describe,
  expect,
  test,
  readFile,
  writeFile,
  join,
  actionDataExtract,
  createActionTestRuntime,
  expectCliError,
  seedDataExtractFixtures,
  seedDuckDbWorkspaceFixture,
  seedSingleTableDuckDbFixture,
  REPO_ROOT,
  toRepoRelativePath,
  withTempFixtureDir,
  seedStackedMergedBandFixture,
};
