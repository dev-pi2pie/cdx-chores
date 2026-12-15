import { describe, expect, spyOn, test } from "bun:test";

import { runCli as runCliInProcess } from "../../../src/command";
import * as commands from "../../../src/cli/commands";
import { EMBEDDED_PACKAGE_VERSION } from "../../../src/cli/program/version-embedded";
import { createCapturedRuntime, runCli } from "../../helpers/cli-test-utils";

describe("CLI root command UX", () => {
  test("supports both -v and -V for version output", () => {
    const lower = runCli(["-v"]);
    const upper = runCli(["-V"]);

    expect(lower.exitCode).toBe(0);
    expect(upper.exitCode).toBe(0);
    expect(lower.stderr).toBe("");
    expect(upper.stderr).toBe("");
    expect(lower.stdout).toContain("cdx-chores");
    expect(upper.stdout).toContain("cdx-chores");
    expect(lower.stdout).toContain(`ver.${EMBEDDED_PACKAGE_VERSION}`);
    expect(upper.stdout).toContain(`ver.${EMBEDDED_PACKAGE_VERSION}`);
  });

  test("the root exposes global options and omits local options and deferred commands", async () => {
    // Global options are registered before the command tree is attached.
    using registration = spyOn(commands, "registerCliCommands");
    await runCliInProcess(["node", "cdx-chores", "--help"], createCapturedRuntime().runtime);
    const [root] = registration.mock.calls[0]!;
    const visible = root.createHelp().visibleOptions(root);
    const flags = visible.map((option) => option.long);
    expect(flags).toEqual(
      expect.arrayContaining([
        "--config",
        "--no-auto-config",
        "--no-config",
        "--color-theme",
        "--no-color",
      ]),
    );
    expect(visible.map(({ short, long }) => [short, long])).toContainEqual(
      expect.arrayContaining(["--absolute", "--abs"]),
    );
    expect(flags).not.toContain("--session-retention");
    expect(flags).not.toContain("--codex-timeout");
    const names = root.commands.flatMap((command) => [command.name(), ...command.aliases()]);
    expect(names).not.toContain("docx");
    expect(names).not.toContain("pdf");
  });
});
