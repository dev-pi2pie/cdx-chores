import { requireNativePrerequisites } from "../../helpers/native-prerequisites";
import {
  describe,
  expect,
  test,
  seedDuckDbWorkspaceFixture,
  runCodexCli,
  withTempFixtureDir,
} from "./codex-support";

describe("CLI data query codex command single-source", () => {
  test("requires --source for multi-object DuckDB codex single-source runs", async () => {
    await requireNativePrerequisites("duckdb");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const inputPath = await seedDuckDbWorkspaceFixture(fixtureDir);
      const result = await runCodexCli(
        fixtureDir,
        ["data", "query", "codex", inputPath, "--intent", "list rows"],
        {
          response: {
            sql: "select * from file",
            reasoning_summary: "unused",
          },
        },
      );

      expect(result.exitCode).toBe(2);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("--source is required for DuckDB query inputs");
      expect(result.stderr).toContain("analytics.events, file, time_entries, users");
    });
  });
});
