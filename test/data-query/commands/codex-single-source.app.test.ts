import { requireNativePrerequisites } from "../../helpers/native-prerequisites";
import {
  readFile,
  join,
  describe,
  expect,
  test,
  seedDataExtractFixtures,
  seedDuckDbWorkspaceFixture,
  runCodexCli,
  withTempFixtureDir,
} from "./codex-support";

describe("CLI data query codex command single-source", () => {
  test("drafts SQL end to end with default assistant output", async () => {
    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const promptPath = join(fixtureDir, "prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          "test/data-sources/fixtures/basic.csv",
          "--intent",
          "show id and name ordered by id",
        ],
        {
          promptPath,
          response: {
            sql: "select id, name from file order by id",
            reasoning_summary: "Projects id and name with stable ordering.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Intent: show id and name ordered by id");
      expect(result.stdout).toContain("Format: csv");
      expect(result.stdout).toContain("Codex Summary: Projects id and name with stable ordering.");
      expect(result.stdout).toContain("SQL:\nselect id, name from file order by id");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("User intent: show id and name ordered by id");
      expect(prompt).toContain("Detected format: csv");
      expect(prompt).toContain("Schema (4 columns):");
      expect(prompt).toContain("1. id: BIGINT");
      expect(prompt).toContain('"status":"active"');
    });
  });

  test("prints SQL only end to end with --print-sql", async () => {
    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          "test/data-sources/fixtures/basic.csv",
          "--intent",
          "count rows",
          "--print-sql",
        ],
        {
          response: {
            sql: "select\n  count(*) as total\nfrom file",
            reasoning_summary: "Counts every row in the file.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout.trim()).toBe("select\n  count(*) as total\nfrom file");
    });
  });

  test("accepts --source on the codex lane for SQLite inputs", async () => {
    await requireNativePrerequisites("sqlite");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const promptPath = join(fixtureDir, "sqlite-prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          "test/data-sources/fixtures/multi.sqlite",
          "--source",
          "users",
          "--intent",
          "list users ordered by id",
        ],
        {
          promptPath,
          extension: "sqlite",
          response: {
            sql: "select id, name from file order by id",
            reasoning_summary: "Uses the selected SQLite source.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Source: users");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("Selected source: users");
    });
  });

  test("accepts DuckDB single-source drafting on the codex lane", async () => {
    await requireNativePrerequisites("duckdb");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const inputPath = await seedDuckDbWorkspaceFixture(fixtureDir);
      const promptPath = join(fixtureDir, "duckdb-source-prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          inputPath,
          "--source",
          "analytics.events",
          "--intent",
          "list analytics events ordered by id",
        ],
        {
          promptPath,
          response: {
            sql: "select id, event_type from file order by id",
            reasoning_summary: "Uses the selected schema-qualified DuckDB source.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Format: duckdb");
      expect(result.stdout).toContain("Source: analytics.events");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("Selected source: analytics.events");
      expect(prompt).toContain("1. id: INTEGER");
      expect(prompt).toContain('"event_type":"login"');
    });
  });

  test("accepts --range on the codex lane for Excel inputs", async () => {
    await requireNativePrerequisites("excel");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const promptPath = join(fixtureDir, "excel-prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          "test/data-sources/fixtures/multi.xlsx",
          "--source",
          "Summary",
          "--range",
          "A1:B3",
          "--intent",
          "show ids and names ordered by id",
        ],
        {
          promptPath,
          extension: "excel",
          response: {
            sql: "select id, name from file order by id",
            reasoning_summary: "Uses the selected Excel range.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Source: Summary");
      expect(result.stdout).toContain("Range: A1:B3");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("Selected source: Summary");
      expect(prompt).toContain("Selected range: A1:B3");
      expect(prompt).toContain("Schema (2 columns):");
    });
  });

  test("accepts --header-row on the codex lane for Excel inputs", async () => {
    await requireNativePrerequisites("excel");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      seedDataExtractFixtures(fixtureDir);
      const promptPath = join(fixtureDir, "header-row-prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          `${fixtureDir}/messy.xlsx`,
          "--source",
          "Summary",
          "--range",
          "B2:E11",
          "--header-row",
          "7",
          "--intent",
          "show ids and status ordered by id",
        ],
        {
          promptPath,
          extension: "excel",
          response: {
            sql: 'select "ID", status from file order by "ID"',
            reasoning_summary: "Uses the selected header row within the reviewed Excel shape.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Source: Summary");
      expect(result.stdout).toContain("Range: B2:E11");
      expect(result.stdout).toContain("Header row: 7");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("Selected source: Summary");
      expect(prompt).toContain("Selected range: B2:E11");
      expect(prompt).toContain("Selected header row: 7");
      expect(prompt).toContain("Schema (4 columns):");
      expect(prompt).toContain("1. ID: DOUBLE");
    });
  });
});
