import { describe, expect, test } from "bun:test";
import { Command } from "commander";

import { runCli as runCliInProcess } from "../../../src/command";
import { actionDoctor } from "../../../src/cli/actions";
import type { DoctorOptions } from "../../../src/cli/actions/doctor";
import { registerCliCommands } from "../../../src/cli/commands";
import { createActionTestRuntime } from "../../helpers/cli-action-test-utils";
import { runCli } from "../../helpers/cli-test-utils";
import { createDoctorFixture } from "../fixtures";

function createProgram(
  options: {
    actionDoctorImpl?: typeof actionDoctor;
  } = {},
): {
  parse: (args: string[]) => Promise<unknown>;
  stdout: { text: string };
  stderr: { text: string };
} {
  const { runtime, stdout, stderr } = createActionTestRuntime({ colorEnabled: false });
  const program = new Command();
  program
    .name("cdx-chores")
    .showHelpAfterError()
    .exitOverride()
    .configureOutput({
      writeOut: (value) => stdout.write(value),
      writeErr: (value) => stderr.write(value),
    });
  registerCliCommands(program, runtime, options);
  return {
    parse: (args) => program.parseAsync(["node", "test", ...args]),
    stdout,
    stderr,
  };
}

describe("doctor command routing", () => {
  test.each([
    [[], { details: false, json: false }],
    [["--details"], { details: true, json: false }],
    [["--json"], { details: false, json: true }],
  ] as const)("routes %j to one selected view", async (args, expected) => {
    const calls: DoctorOptions[] = [];
    const program = createProgram({
      actionDoctorImpl: async (_runtime, options) => {
        calls.push(options ?? {});
      },
    });

    await program.parse(["doctor", ...args]);

    expect(calls).toEqual([expected]);
    expect(program.stderr.text).toBe("");
  });

  test.each([
    ["--details", "--json"],
    ["--json", "--details"],
    ["--details", "--terminal-theme"],
    ["--terminal-theme", "--details"],
  ] as const)("rejects conflicting view flags in order %s then %s", async (first, second) => {
    const fixture = createDoctorFixture();
    let actionCalls = 0;
    const program = createProgram({
      actionDoctorImpl: async (runtime, options) => {
        actionCalls += 1;
        await actionDoctor(runtime, { ...options, inspectors: fixture.inspectors });
      },
    });

    let exitCode: number | undefined;
    try {
      await program.parse(["doctor", first, second]);
    } catch (error) {
      exitCode = (error as { exitCode?: number }).exitCode;
    }

    expect(exitCode).toBe(1);
    const conflicting =
      first === "--terminal-theme" || second === "--terminal-theme" ? "--terminal-theme" : "--json";
    expect(program.stderr.text).toContain("cannot be used with option");
    expect(program.stderr.text).toContain("--details");
    expect(program.stderr.text).toContain(conflicting);
    expect(program.stderr.text).toContain("Usage: cdx-chores doctor [options]");
    expect(actionCalls).toBe(0);
    expect(fixture.calls).toEqual({ commands: [], encoders: 0, query: 0, codex: 0 });
  });

  test.each([false, true])(
    "reports supplied background evidence without dependency discovery (json=%s)",
    async (json) => {
      const source = "Test measurement";
      const fixture = createDoctorFixture();
      const program = createProgram({
        actionDoctorImpl: async (runtime, options) => {
          await actionDoctor(runtime, {
            ...options,
            inspectors: fixture.inspectors,
            terminalBackground: {
              luminance: 1,
              backgroundColor: "#ffffff",
              source,
            },
          });
        },
      });
      await program.parse(["doctor", "--terminal-theme", ...(json ? ["--json"] : [])]);

      expect(fixture.calls).toEqual({ commands: [], encoders: 0, query: 0, codex: 0 });
      expect(program.stderr.text).toBe("");
      if (json) {
        expect(JSON.parse(program.stdout.text)).toEqual({
          theme: "light",
          backgroundColor: "#ffffff",
          source,
          reason: null,
          palette: { theme: "light", origin: "detected" },
        });
      } else {
        expect(program.stdout.text).toMatch(/Terminal theme\s+Light/u);
        expect(program.stdout.text).toMatch(/Terminal theme\s+Light \(Test measurement\)/u);
        expect(program.stdout.text).toMatch(/Background color\s+#ffffff/u);
        expect(program.stdout.text).toMatch(/^Palette\s+Light \(auto\)$/mu);
      }
    },
  );

  test("reports unknown independently of an explicit palette and keeps JSON on stdout", () => {
    const text = runCli(["doctor", "--terminal-theme"]);
    expect(text.exitCode).toBe(0);
    expect(text.stderr).toBe("");
    expect(text.stdout).toMatch(/^Terminal theme +Not reported$/mu);
    expect(text.stdout).toMatch(/^Detection +Background unavailable$/mu);
    const automatic = runCli(["doctor", "--terminal-theme", "--json"], undefined, {
      CDX_CHORES_GHOSTTY_LAUNCH_HINT: undefined,
    });
    const forced = runCli(["doctor", "--terminal-theme", "--json", "--color-theme=light"]);
    expect(automatic.exitCode).toBe(0);
    expect(forced.exitCode).toBe(0);
    expect(automatic.stderr).toBe("");
    expect(forced.stderr).toBe("");
    expect(JSON.parse(automatic.stdout)).toMatchObject({
      theme: "unknown",
      source: null,
      backgroundColor: null,
      reason: "Background unavailable",
      palette: { theme: "dark", origin: "fallback" },
    });
    expect(JSON.parse(forced.stdout)).toMatchObject({
      theme: "unknown",
      palette: { theme: "light", origin: "explicit" },
    });
  });

  test("reports the invocation palette when the caller supplies a theme to runCli", async () => {
    const { runtime, stdout, stderr } = createActionTestRuntime({ colorEnabled: false });
    await runCliInProcess(["node", "test", "doctor", "--terminal-theme", "--json"], {
      ...runtime,
      terminalTheme: "light",
    });
    expect(stderr.text).toBe("");
    expect(JSON.parse(stdout.text)).toMatchObject({
      theme: "unknown",
      source: null,
      palette: { theme: "light", origin: "detected" },
    });
  });

  test("exposes accepted help text and built-CLI conflict behavior", () => {
    const help = runCli(["doctor", "--help"]);
    const conflict = runCli(["doctor", "--details", "--json"]);

    expect(help.exitCode).toBe(0);
    expect(help.stderr).toBe("");
    expect(help.stdout).toMatch(/--details\s+Output detailed human-readable evidence/u);
    expect(conflict.exitCode).toBe(1);
    expect(conflict.stdout).toBe("");
    expect(conflict.stderr).toContain(
      "error: option '--details' cannot be used with option '--json'",
    );
    expect(conflict.stderr).toContain("Usage: cdx-chores doctor [options]");
  });

  test("routes all three views through the built CLI", () => {
    const compact = runCli(["doctor"]);
    const details = runCli(["doctor", "--details"]);
    const json = runCli(["doctor", "--json"]);

    expect(compact.exitCode).toBe(0);
    expect(compact.stderr).toBe("");
    expect(compact.stdout).toContain("Workflows:");
    expect(compact.stdout).not.toContain("Platform:");
    expect(details.exitCode).toBe(0);
    expect(details.stderr).toBe("");
    expect(details.stdout).toContain("Platform:");
    expect(details.stdout).toContain("Markdown PDF renderer capabilities:");
    expect(json.exitCode).toBe(0);
    expect(json.stderr).toBe("");
    expect(JSON.parse(json.stdout)).toHaveProperty("capabilities");
  });
});
