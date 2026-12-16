import { requireNativePrerequisites } from "../../helpers/native-prerequisites";
import {
  readFile,
  join,
  describe,
  expect,
  test,
  seedDuckDbWorkspaceFixture,
  runCodexCli,
  withTempFixtureDir,
} from "./codex-support";

describe("CLI data query codex command workspace", () => {
  test("accepts --relation on the codex lane for SQLite workspace inputs", async () => {
    await requireNativePrerequisites("sqlite");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const promptPath = join(fixtureDir, "sqlite-workspace-prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          "test/data-sources/fixtures/multi.sqlite",
          "--relation",
          "users",
          "--relation",
          "entries=time_entries",
          "--intent",
          "join users with time entries",
        ],
        {
          promptPath,
          extension: "sqlite",
          response: {
            sql: "select users.name, entries.hours from users join entries on users.id = entries.entry_id order by users.id",
            reasoning_summary: "Uses the selected SQLite workspace relations.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Relations: users, entries");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("Use only these relation names: users, entries.");
      expect(prompt).toContain("Relation users (source: users)");
      expect(prompt).toContain("Relation entries (source: time_entries)");
      expect(prompt).toContain("1. entry_id: BIGINT");
      expect(prompt).toContain("3. hours: BIGINT");
      expect(prompt).toContain('"entry_id":"1"');
    });
  });

  test("accepts inline --relation=<binding> syntax on the codex workspace lane", async () => {
    await requireNativePrerequisites("sqlite");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const promptPath = join(fixtureDir, "sqlite-inline-workspace-prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          "test/data-sources/fixtures/multi.sqlite",
          "--relation=users",
          "--relation=entries=time_entries",
          "--intent",
          "join users with time entries",
        ],
        {
          promptPath,
          extension: "sqlite",
          response: {
            sql: "select users.id, entries.hours from users join entries on users.id = entries.entry_id order by users.id",
            reasoning_summary: "Uses inline workspace relation bindings.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Relations: users, entries");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("Use only these relation names: users, entries.");
      expect(prompt).toContain("Relation entries (source: time_entries)");
    });
  });

  test("accepts comma-separated --relation bundles on the codex workspace lane", async () => {
    await requireNativePrerequisites("sqlite");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const promptPath = join(fixtureDir, "sqlite-bundled-workspace-prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          "test/data-sources/fixtures/multi.sqlite",
          "--relation",
          "users,entries=time_entries",
          "--intent",
          "join users with time entries",
        ],
        {
          promptPath,
          extension: "sqlite",
          response: {
            sql: "select users.id, entries.hours from users join entries on users.id = entries.entry_id order by users.id",
            reasoning_summary: "Uses bundled workspace relation bindings.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Relations: users, entries");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("Use only these relation names: users, entries.");
      expect(prompt).toContain("Relation entries (source: time_entries)");
    });
  });

  test("accepts DuckDB workspace relations on the codex lane", async () => {
    await requireNativePrerequisites("duckdb");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const inputPath = await seedDuckDbWorkspaceFixture(fixtureDir);
      const promptPath = join(fixtureDir, "duckdb-workspace-prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          inputPath,
          "--relation",
          "users",
          "--relation",
          "events=analytics.events",
          "--intent",
          "join users with analytics events",
        ],
        {
          promptPath,
          response: {
            sql: "select users.name, events.event_type from users join events on users.id = events.user_id order by events.id",
            reasoning_summary: "Uses DuckDB workspace relations.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Format: duckdb");
      expect(result.stdout).toContain("Relations: users, events");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("Detected format: duckdb");
      expect(prompt).toContain("Relation events (source: analytics.events)");
    });
  });

  test("prints SQL only for SQLite workspace codex drafting", async () => {
    await requireNativePrerequisites("sqlite");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          "test/data-sources/fixtures/multi.sqlite",
          "--relation",
          "users",
          "--relation",
          "entries=time_entries",
          "--intent",
          "join users with time entries",
          "--print-sql",
        ],
        {
          extension: "sqlite",
          response: {
            sql: "select users.id, entries.hours from users join entries on users.id = entries.entry_id",
            reasoning_summary: "unused in print-sql mode",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout.trim()).toBe(
        "select users.id, entries.hours from users join entries on users.id = entries.entry_id",
      );
    });
  });

  test("allows explicit file aliases on the codex workspace lane", async () => {
    await requireNativePrerequisites("sqlite");

    await withTempFixtureDir("query-codex-cli", async (fixtureDir) => {
      const promptPath = join(fixtureDir, "sqlite-file-workspace-prompt.txt");
      const result = await runCodexCli(
        fixtureDir,
        [
          "data",
          "query",
          "codex",
          "test/data-sources/fixtures/multi.sqlite",
          "--relation",
          "file=users",
          "--intent",
          "list users",
        ],
        {
          promptPath,
          extension: "sqlite",
          response: {
            sql: "select id, name from file order by id",
            reasoning_summary: "Uses the explicit workspace alias file.",
          },
        },
      );

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      expect(result.stdout).toContain("Relations: file");

      const prompt = await readFile(promptPath, "utf8");
      expect(prompt).toContain("Use only these relation names: file.");
      expect(prompt).toContain("Relation file (source: users)");
    });
  });
});
