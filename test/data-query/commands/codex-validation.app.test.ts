import { requireNativePrerequisites } from "../../helpers/native-prerequisites";
import { describe, expect, test, runCodexCli, withTempFixtureDir } from "./codex-support";

describe("CLI data query codex command validation", () => {
  test("rejects duplicate workspace aliases on the codex lane", async () => {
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
          "users=active_users",
          "--intent",
          "list users",
        ],
        {
          extension: "sqlite",
          response: {
            sql: "select 1",
            reasoning_summary: "unused",
          },
        },
      );

      expect(result.exitCode).toBe(2);
      expect(result.stderr).toContain("Duplicate workspace relation alias: users.");
    });
  });

  test("rejects malformed workspace aliases on the codex lane", async () => {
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
          "1users=users",
          "--intent",
          "list users",
        ],
        {
          extension: "sqlite",
          response: {
            sql: "select 1",
            reasoning_summary: "unused",
          },
        },
      );

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(
        "option '--relation <binding>' argument '1users=users' is invalid",
      );
      expect(result.stderr).toContain("simple SQL identifier");
    });
  });

  test("rejects empty comma-separated workspace bundles on the codex lane", async () => {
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
          "users,,entries=time_entries",
          "--intent",
          "list users",
        ],
        {
          extension: "sqlite",
          response: {
            sql: "select 1",
            reasoning_summary: "unused",
          },
        },
      );

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(
        "option '--relation <binding>' argument 'users,,entries=time_entries' is invalid",
      );
      expect(result.stderr).toContain("--relation bundle cannot contain empty bindings");
    });
  });
});
