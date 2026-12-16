import { expect, spyOn, test } from "bun:test";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runCli } from "../../../src/command";
import { buildHeaderSuggestionFollowUpCommand } from "../../../src/cli/data-workflows/header-mapping-flow";
import {
  buildSourceShapeFollowUpCommand,
  buildSourceShapeHeaderSuggestionFollowUpCommand,
} from "../../../src/cli/data-workflows/source-shape-flow";
import * as interactive from "../../../src/cli/interactive";
import type { RunCliOptions } from "../../../src/cli/types";
import { createCapturedRuntime, withTempFixtureDir } from "../../helpers/cli-test-utils";

async function invoke(
  cwd: string,
  args: string[],
  displayPathStyle?: RunCliOptions["displayPathStyle"],
) {
  const { stdout, stderr, runtime } = createCapturedRuntime({ cwd });
  const previous = process.exitCode;
  try {
    process.exitCode = 0;
    await runCli(["node", "cdx-chores", "--no-auto-config", ...args], {
      ...runtime,
      displayPathStyle,
      stdin: { isTTY: true } as NodeJS.ReadStream,
    });
    return { out: stdout.text, err: stderr.text, status: process.exitCode };
  } finally {
    process.exitCode = previous ?? 0;
  }
}

const convert = ["data", "csv-to-json", "-i", "rows.csv"];
const selected = "--config=prefs.toml";

test("absolute output escapes terminal controls without changing file operations", () =>
  withTempFixtureDir("display-control", async (root) => {
    const cwd = join(root, "data\u200bdir");
    await mkdir(cwd);
    await writeFile(join(cwd, "rows.csv"), "name\nsample\n");
    await writeFile(join(cwd, "prefs.toml"), '[cli]\npath-style="absolute"\nno-color=true');
    for (const args of [convert, ["data", "preview", "rows.csv"]]) {
      const result = await invoke(cwd, [selected, ...args]);
      expect(result.status).toBe(0);
      expect(result.out).toContain("data\\u200bdir");
      expect(result.out).not.toContain("\u200b");
      expect(result.out).not.toContain("\x1b");
    }
    expect(JSON.parse(await readFile(join(cwd, "rows.json"), "utf8"))).toEqual([
      { name: "sample" },
    ]);
  }));

test("follow-up commands quote absolute paths as literal shell arguments", () => {
  const cwd = "/work/Team's $space";
  const { runtime } = createCapturedRuntime({ cwd, displayPathStyle: "absolute" });
  const options = {
    runtime,
    inputPath: cwd + "/book.xlsx",
    artifactPath: cwd + "/saved.json",
    format: "excel",
  } as const;
  const header = buildHeaderSuggestionFollowUpCommand({
    ...options,
    commandPath: ["data", "extract"],
    shape: { source: "$sheet" },
    tailArgs: [],
  });
  expect(header).toContain("--source '$sheet'");
  const optionLikeSheet = buildHeaderSuggestionFollowUpCommand({
    ...options,
    commandPath: ["data", "extract"],
    shape: { source: "--no-color" },
    tailArgs: [],
  });
  expect(optionLikeSheet).toContain("--source=--no-color");
  const relative = {
    ...options,
    runtime: { ...runtime, displayPathStyle: "relative" as const },
    inputPath: cwd + "/--help.xlsx",
    artifactPath: cwd + "/-plan.json",
  };
  expect(buildSourceShapeFollowUpCommand(relative)).toContain(
    "extract ./--help.xlsx --input-format excel --source-shape ./-plan.json",
  );
  const windows = buildSourceShapeFollowUpCommand({
    ...options,
    runtime: { ...runtime, platform: "win32" },
    inputPath: "C:\\Work Folder\\book.xlsx",
  });
  expect(windows).toStartWith("POSIX shell: cdx-chores data extract 'C:\\Work Folder\\book.xlsx'");
  const manual = buildSourceShapeFollowUpCommand({
    ...options,
    artifactPath: cwd + "/saved\tplan.json",
  });
  expect(manual).toContain("Enter the command manually");
  expect(manual).not.toContain("cdx-chores");
  expect(buildSourceShapeFollowUpCommand({ ...options, inputPath: "book\x1b[31m.xlsx" })).toContain(
    "Enter the command manually",
  );
  for (const command of [
    buildSourceShapeFollowUpCommand(options),
    buildSourceShapeHeaderSuggestionFollowUpCommand(options),
    header,
  ]) {
    expect(command).toContain("'/work/Team'\\''s $space/book.xlsx'");
    expect(command).toContain("'/work/Team'\\''s $space/saved.json'");
  }
});

test("path preferences change the displayed destination and preserve the input and output files", () =>
  withTempFixtureDir("display-output", async (cwd) => {
    const input = join(cwd, "rows.csv");
    await writeFile(input, "name\nsample\n");
    const output = join(cwd, "rows.json");
    for (const [style, flags, injected, expected] of [
      ["relative", [selected], undefined, "rows.json"],
      ["absolute", [selected], undefined, output],
      ["relative", ["--abs", selected], undefined, output],
      ["relative", [selected, "--absolute"], undefined, output],
      ["absolute", [selected], "relative", "rows.json"],
      ["relative", [selected], "absolute", output],
    ] as const) {
      await writeFile(join(cwd, "prefs.toml"), '[cli]\npath-style="' + style + '"');
      const result = await invoke(cwd, [...convert, "--overwrite", ...flags], injected);
      expect(result).toEqual({
        status: 0,
        err: "",
        out: "Wrote JSON: " + expected + "\nRows: 1\n",
      });
      expect(JSON.parse(await readFile(output, "utf8"))).toEqual([{ name: "sample" }]);
    }
    expect(await readFile(input, "utf8")).toBe("name\nsample\n");
    expect((await readdir(cwd)).sort()).toEqual(["prefs.toml", "rows.csv", "rows.json"]);
  }));

test("absolute display preserves masking in Doctor and diagnostics after a helper error", () =>
  withTempFixtureDir("display-mask", async (root) => {
    const cwd = join(root, "work");
    await mkdir(cwd);
    await writeFile(join(cwd, "rows.csv"), "name\nsample\n");
    await writeFile(
      join(root, "private.toml"),
      '[cli]\ncolor-theme="dark"\npath-style="absolute"\nno-color=true\ncodex-speed="inherit"',
    );
    const config = "--config=../private.toml";
    const converted = await invoke(cwd, [config, ...convert]);
    expect(converted.status).toBe(0);
    expect(converted.out).toContain(join(cwd, "rows.json"));
    const menu = spyOn(interactive, "runInteractiveMode").mockResolvedValue(undefined);
    try {
      for (const args of [[], ["interactive"], ["batch-rename", ".", "--dry-run"]]) {
        const result = await invoke(cwd, [config, ...args]);
        expect(result.status).toBe(2);
        expect(result.err).toContain("codex-speed");
        expect(result.err).toContain("<external>");
        expect(result.err).not.toContain("private.toml");
        expect(result.err).not.toContain(root);
      }
      expect(menu).not.toHaveBeenCalled();
    } finally {
      menu.mockRestore();
    }
    for (const flags of [[], ["--json"]]) {
      const result = await invoke(cwd, ["doctor", "config", config, ...flags]);
      expect(result.status).toBe(2);
      expect(result.out).toContain("<external>");
      expect(result.out).not.toContain("private.toml");
      expect(result.out).not.toContain(root);
      if (flags.length) expect(JSON.parse(result.out).configuration.issueCount).toBe(1);
    }
  }));

test("a display error blocks writes and suppresses effective settings despite matching CLI overrides", () =>
  withTempFixtureDir("display-invalid", async (cwd) => {
    await writeFile(join(cwd, "rows.csv"), "name\nsample\n");
    for (const invalid of ['path-style="abs"', 'no-color="false"']) {
      await writeFile(join(cwd, "prefs.toml"), "[cli]\n" + invalid + "\n[codex-bench]\nruns=1");
      const flags = [selected, "--abs", "--no-color"];
      const result = await invoke(cwd, [...convert, ...flags]);
      expect(result.status).toBe(2);
      expect(result.err).toContain("Invalid option value");
      expect(await Bun.file(join(cwd, "rows.json")).exists()).toBe(false);
      const doctor = await invoke(cwd, [...flags, "doctor", "config", "--json"]);
      expect(doctor.status).toBe(2);
      const { issues, sections } = JSON.parse(doctor.out).configuration;
      expect(issues).toMatchObject([{ scope: "global", keys: [invalid.split("=")[0]] }]);
      expect(sections).toMatchObject({
        cli: { status: "invalid", effective: null },
        interactive: { status: "blocked", effective: null },
        "codex-bench": { status: "blocked", effective: null },
      });
    }
  }));
