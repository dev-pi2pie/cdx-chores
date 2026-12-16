import { describe, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { actionDataQuery } from "../../../src/cli/actions";
import { getDisplayWidth } from "../../../src/cli/text-display-width";
import { createDuckDbConnection, listDataQuerySources } from "../../../src/cli/duckdb/query";
import { createActionTestRuntime, expectCliError } from "../../helpers/cli-action-test-utils";
import {
  seedAmbiguousDuckDbSourceFixture,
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
  actionDataQuery,
  getDisplayWidth,
  createDuckDbConnection,
  listDataQuerySources,
  createActionTestRuntime,
  expectCliError,
  seedDataExtractFixtures,
  seedAmbiguousDuckDbSourceFixture,
  seedDuckDbWorkspaceFixture,
  seedSingleTableDuckDbFixture,
  REPO_ROOT,
  toRepoRelativePath,
  withTempFixtureDir,
  seedStackedMergedBandFixture,
};
