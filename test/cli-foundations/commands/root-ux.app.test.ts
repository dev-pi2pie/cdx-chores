import { describe, expect, test } from "bun:test";
import { Command } from "commander";

import { registerCliCommands } from "../../../src/cli/commands";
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

  test("the root omits deferred docx and pdf command families", () => {
    const root = new Command();
    registerCliCommands(root, createCapturedRuntime().runtime);
    const names = root.commands.flatMap((command) => [command.name(), ...command.aliases()]);
    expect(names).not.toContain("docx");
    expect(names).not.toContain("pdf");
  });
});
