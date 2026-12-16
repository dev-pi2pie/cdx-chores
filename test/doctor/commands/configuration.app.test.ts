import { expect, spyOn, test } from "bun:test";
import * as childProcess from "node:child_process";
import { spawn } from "node:child_process";
import { link, mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runCli } from "../../../src/command";
import * as loader from "../../../src/cli/configuration/loader";
import { resolveConfiguration } from "../../../src/cli/configuration/resolution";
import { configurationReport } from "../../../src/cli/doctor/configuration/report";
import { describeDiscovery } from "../../../src/cli/doctor/configuration/discovery";
import * as inspection from "../../../src/cli/doctor/inspect";
import * as menu from "../../../src/cli/interactive/menu";
import * as doctor from "../../../src/cli/interactive/doctor";
import {
  createCapturedRuntime,
  runCli as runProcess,
  withTempFixtureDir,
} from "../../helpers/cli-test-utils";

function blockInspectionLaunches() {
  // The SDK and app-server adapters import the named export, not the default object.
  return spyOn(childProcess, "spawn").mockImplementation(() => {
    throw Error("Configuration inspection must not start a subprocess");
  });
}

async function invoke(cwd: string, ...args: string[]) {
  const { runtime, stdout, stderr } = createCapturedRuntime({ cwd, colorEnabled: false });
  const previous = process.exitCode;
  const previousRoot = process.env.XDG_CONFIG_HOME;
  try {
    process.env.XDG_CONFIG_HOME = join(cwd, "profile");
    process.exitCode = 0;
    await runCli(["node", "cdx-chores", ...args], runtime);
    return { status: process.exitCode, out: stdout.text, err: stderr.text };
  } finally {
    process.exitCode = previous ?? 0;
    if (previousRoot === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previousRoot;
  }
}

test("selector errors and version requests never load configuration", () =>
  withTempFixtureDir("config-selectors", async (cwd) => {
    const read = spyOn(loader, "loadConfiguration");
    try {
      for (const args of [
        ["--config"],
        ["--config=", "doctor"],
        ["--config=a.toml", "--no-config", "doctor"],
        ["--no-config", "--no-auto-config", "--config", "a.toml", "doctor"],
        ["--config=a.toml", "doctor", "--config", "a.toml"],
        ["--no-config", "doctor", "--no-config"],
        ["--no-auto-config", "doctor", "--no-auto-config"],
      ]) {
        expect(await invoke(cwd, ...args)).toMatchObject({
          status: 2,
          out: "",
          err: expect.stringContaining("config"),
        });
      }
      for (const flag of ["--version", "-v", "-V"]) {
        expect((await invoke(cwd, "--config=missing.toml", flag)).status).toBe(0);
      }
      expect(read).not.toHaveBeenCalled();
    } finally {
      read.mockRestore();
    }
  }));

test("Doctor accepts globals around its command names and complete local options", () =>
  withTempFixtureDir("doctor-placement", async (cwd) => {
    await writeFile(join(cwd, "prefs.toml"), "[codex-bench]\nruns = 7");
    const selector = ["--config", "prefs.toml"];
    const text = await invoke(cwd, ...selector, "doctor", "config");
    expect(text).toMatchObject({ status: 0, err: "" });
    expect(text.out).toContain("prefs.toml");
    for (const args of [
      ["doctor", ...selector, "config"],
      ["doctor", "config", ...selector],
    ])
      expect(await invoke(cwd, ...args)).toEqual(text);

    for (const args of [
      ["doctor", "config", "--config=prefs.toml", "--json"],
      ["doctor", "config", "--json", ...selector, "--no-color"],
      ["--abs", "doctor", "--no-color", "--color-theme=dark", "config", ...selector, "--json"],
      ["doctor", ...selector, "config", "--no-auto-config", "--json"],
    ]) {
      const result = await invoke(cwd, ...args);
      expect(result).toMatchObject({ status: 0, err: "" });
      expect(
        JSON.parse(result.out).configuration.sections["codex-bench"].effective.runs.value,
      ).toBe(7);
    }
    for (const flags of [
      ["--no-config"],
      ["--no-auto-config"],
      ["--no-auto-config", "--no-config"],
    ]) {
      const result = await invoke(cwd, "doctor", "config", ...flags, "--json");
      expect(result.status).toBe(0);
      expect(JSON.parse(result.out).configuration.mode).toBe("disabled");
    }
  }));

test("duplicate display options fail across command boundaries before discovery", () =>
  withTempFixtureDir("doctor-duplicates", async (cwd) => {
    const read = spyOn(loader, "loadConfiguration");
    try {
      for (const [first, second] of [
        ["--abs", "--absolute"],
        ["--absolute", "--abs"],
        ["--abs", "--abs"],
        ["--absolute", "--absolute"],
        ["--no-color", "--no-color"],
        ["--color-theme=dark", "--color-theme=dark"],
      ] as const) {
        expect(await invoke(cwd, first, "doctor", "config", second)).toMatchObject({
          status: 2,
          out: "",
          err: expect.stringContaining("may only be specified once"),
        });
      }
      expect(
        (await invoke(cwd, "doctor", "--color-theme", "dark", "config", "--color-theme=light"))
          .status,
      ).toBe(2);
      expect(read).not.toHaveBeenCalled();
    } finally {
      read.mockRestore();
    }
  }));

test("configuration help and invalid usage skip discovery, inspection skips dependency checks", () =>
  withTempFixtureDir("doctor-config", async (cwd) => {
    using launches = blockInspectionLaunches();
    expect(Object.is(spawn, launches)).toBe(true);
    const read = spyOn(loader, "loadConfiguration");
    const inspect = spyOn(inspection, "inspectDoctor").mockRejectedValue(
      Error("unexpected dependency check"),
    );
    try {
      for (const args of [
        ["--config", "missing.toml", "doctor", "config", "--help"],
        ["doctor", "--no-auto-config", "config", "--help", "--config=missing.toml"],
      ]) {
        const help = await invoke(cwd, ...args);
        expect(help.status).toBe(0);
        expect(help.err).toBe("");
        expect(help.out.trim()).not.toBe("");
      }
      for (const args of [
        ["config", "interactive"],
        ["--json", "config"],
        ["--json", "--config=prefs.toml", "config"],
        ["--details", "--", "config"],
        ["--config", "missing.toml", "--", "config"],
        ["--", "config"],
        ["config", "--details"],
        ["--terminal-theme", "config"],
        ["config", "--codex-model", "M"],
        ["config", "--runs", "1"],
        ["config", "--case=A=fast"],
        ["config", "--", "--no-config"],
      ]) {
        expect(await invoke(cwd, "doctor", ...args)).toMatchObject({
          status: 2,
          out: "",
          err: expect.stringContaining("Usage:"),
        });
      }
      expect((await invoke(cwd, "--", "doctor", "config")).status).toBe(2);
      expect(read).not.toHaveBeenCalled();
      const result = await invoke(cwd, "--no-config", "doctor", "config", "--json");
      expect(result).toMatchObject({ status: 0, err: "" });
      expect(JSON.parse(result.out).configuration).toMatchObject({
        mode: "disabled",
        status: "healthy",
        issueCount: 0,
        sources: [{ state: "skipped" }, { state: "skipped" }],
      });
      const missing = await invoke(cwd, "--config", "missing.toml", "doctor", "config");
      expect(missing.status).toBe(2);
      expect(missing.out).toContain("Failed selections");
      expect(missing.out).toContain("missing.toml");
      expect(missing.out).not.toMatch(/Loaded files|Files\s+none/);
      expect(inspect).not.toHaveBeenCalled();
      expect(launches).not.toHaveBeenCalled();
      expect(await readdir(cwd)).toEqual([]);
      await writeFile(join(cwd, "tiers.toml"), '[codex-bench]\ncase=["model-b=ultrafast"]');
      for (const flags of [[], ["--json"]]) {
        const result = await invoke(cwd, "doctor", "config", "--config=tiers.toml", ...flags);
        expect(result).toMatchObject({ status: 0, err: "" });
        expect(result.out).toContain("model-b");
        expect(inspect).not.toHaveBeenCalled();
        expect(launches).not.toHaveBeenCalled();
      }
    } finally {
      read.mockRestore();
      inspect.mockRestore();
    }
  }));

test("Doctor validates a masked JSONC file without disclosing its editor reference", () =>
  withTempFixtureDir("editor-reference", async (root) => {
    const cwd = join(root, "work");
    await mkdir(cwd);
    const env = { HOME: cwd, USERPROFILE: cwd, APPDATA: cwd, XDG_CONFIG_HOME: cwd };
    const name = "private.jsonc";
    for (const valid of [true, false]) {
      const value = valid ? "./secret.json" : ["./secret.json"];
      await writeFile(join(root, name), "// editor\n" + JSON.stringify({ $schema: value }));
      const result = runProcess(["--config", "../" + name, "doctor", "config", "--json"], cwd, env);
      expect(result.exitCode).toBe(valid ? 0 : 2);
      expect(result.stderr).toBe("");
      expect(result.stdout).not.toMatch(/secret|private\.jsonc/);
      expect(result.stdout).toContain("<external>");
      const config = JSON.parse(result.stdout).configuration;
      expect(config.sections.cli.status).toBe(valid ? "valid" : "blocked");
      if (!valid) expect(config.issues).toMatchObject([{ code: "CONFIG_METADATA", lines: [2] }]);
    }
  }));

test("one file selected with two extensions invalidates both selections with one issue", () =>
  withTempFixtureDir("doctor-shared", async (cwd) => {
    const user = join(cwd, "profile");
    await mkdir(user);
    const project = join(cwd, "cdx-chores.json");
    await writeFile(project, "not parsed");
    await link(project, join(user, "cdx-chores.toml"));
    const result = runProcess(["doctor", "config", "--json"], cwd, { XDG_CONFIG_HOME: user });
    expect(result.exitCode).toBe(2);
    const { sources, issues } = JSON.parse(result.stdout).configuration;
    expect(sources).toMatchObject([
      { source: "user", state: "shared", validation: "invalid", selected: { format: "toml" } },
      { source: "project", validation: "invalid", selected: { format: "json" } },
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe("CONFIG_FORMAT_CONFLICT");
    const text = runProcess(["doctor", "config"], cwd, { XDG_CONFIG_HOME: user });
    expect(text.stdout).toContain("shared with Project");
    expect(text.stdout).not.toContain("Loaded files");
    expect(text.stdout.match(/CONFIG_FORMAT_CONFLICT/g)).toHaveLength(1);
  }));

test("Interactive Configuration ends the session after reporting the startup snapshot", () =>
  withTempFixtureDir("doctor-session", async (cwd) => {
    using launches = blockInspectionLaunches();
    expect(Object.is(spawn, launches)).toBe(true);
    const path = join(cwd, "startup.toml");
    const changed = '[interactive]\ncodex-timeout="1ms"';
    await writeFile(
      path,
      '[cli]\nsession-retention="delete"\n[interactive]\ncodex-timeout="90s"\n[codex-bench]\nruns=0',
    );
    const select = spyOn(menu, "selectInteractiveAction")
      .mockResolvedValueOnce("doctor")
      .mockResolvedValue("cancel");
    const output = spyOn(doctor, "selectInteractiveDoctorOutput").mockImplementation(async () => {
      await writeFile(path, changed);
      return "configuration";
    });
    const inspect = spyOn(inspection, "inspectDoctor").mockRejectedValue(
      Error("unexpected dependency check"),
    );
    const read = spyOn(loader, "loadConfiguration");
    try {
      const result = await invoke(
        cwd,
        "--config",
        "startup.toml",
        "interactive",
        "--codex-model",
        "MixedCase",
      );
      expect(result).toMatchObject({ status: 0, err: "" });
      expect(result.out.match(/cdx-chores doctor config/g)).toHaveLength(1);
      expect(result.out).toContain("Loaded files");
      expect(result.out).toContain("validation errors");
      expect(result.out).toContain("90s (preset [interactive])");
      expect(result.out).toContain("delete (preset [cli])");
      expect(result.out).toContain("MixedCase (CLI flag)");
      expect(result.out).toContain("[codex-bench]  invalid");
      expect(result.out).not.toContain("Cancelled.");
      expect(select).toHaveBeenCalledTimes(1);
      expect(output).toHaveBeenCalledTimes(1);
      expect(await readdir(cwd)).toEqual(["startup.toml"]);
      expect(await readFile(path, "utf8")).toBe(changed);
      expect(read).toHaveBeenCalledTimes(1);
      expect(inspect).not.toHaveBeenCalled();
      expect(launches).not.toHaveBeenCalled();
    } finally {
      read.mockRestore();
      inspect.mockRestore();
      output.mockRestore();
      select.mockRestore();
    }
  }));

test("equal normalized speeds still identify the section supplying the menu setting", () =>
  withTempFixtureDir("doctor-sources", async (cwd) => {
    const args = ["--config", "prefs.toml", "doctor", "config"];
    await writeFile(
      join(cwd, "prefs.toml"),
      '[cli]\ncodex-speed="fast"\n[interactive]\ncodex-speed="FAST"',
    );
    const text = await invoke(cwd, ...args);
    expect(text.status).toBe(0);
    expect(text.out).toContain("fast (preset [cli])");
    expect(text.out).toContain("fast (preset [interactive])");
    const { sections } = JSON.parse((await invoke(cwd, ...args, "--json")).out).configuration;
    for (const name of ["cli", "interactive"]) {
      expect(sections[name].effective["codex-speed"]).toEqual({
        value: "fast",
        source: "explicit",
        sourceSection: name,
      });
    }
  }));

test("Doctor shows the benchmark only for a declared section or shared file settings", () =>
  withTempFixtureDir("doctor-visibility", async (cwd) => {
    using launches = blockInspectionLaunches();
    async function inspect(data: string) {
      await writeFile(join(cwd, "test.toml"), data);
      const args = ["doctor", "config", "--config=test.toml"];
      const text = await invoke(cwd, ...args);
      const json = await invoke(cwd, ...args, "--json");
      for (const result of [text, json]) expect(result).toMatchObject({ status: 0, err: "" });
      const bench = JSON.parse(json.out).configuration.sections["codex-bench"];
      expect(text.out.includes("[codex-bench]")).toBe(!!bench);
      return bench;
    }
    expect(await inspect("")).toBeUndefined();
    expect(
      await inspect(
        '[cli]\nno-color=true\ncodex-model="M"\ncodex-speed="fast"\ncodex-timeout="1s"',
      ),
    ).toBeUndefined();
    const empty = await inspect("[codex-bench]");
    expect(empty.effective["session-retention"]).toEqual({ value: "keep", source: "default" });
    const shared = await inspect('[cli]\nsession-retention="keep"');
    expect(shared.effective["session-retention"]).toEqual({
      value: "keep",
      source: "explicit",
      sourceSection: "cli",
    });
    for (const key of ["codex-model", "codex-speed"]) {
      expect(shared.effective[key]).toEqual({ value: null, source: "inherited" });
    }
    expect(shared.workload).toEqual({ pairs: 1, warmups: 1, measured: 3, total: 4 });
    expect(launches).not.toHaveBeenCalled();
  }));

test("Doctor identifies shared and overridden preferences in the two-case Preset", () =>
  withTempFixtureDir("doctor-benchmark", async (cwd) => {
    using launches = blockInspectionLaunches();
    const cli = '[cli]\ncodex-model="gpt-6-luna"\ncodex-speed="fast"\nsession-retention="delete"';
    const cases = '[codex-bench]\ncase=["gpt-6-luna=fast","gpt-6.2-sol=ultrafast"]';
    const overrides =
      'codex-provider="openai"\ncodex-reasoning-effort="low"\ncodex-timeout="30s"\n[interactive]\ncodex-reasoning-effort="medium"\nsession-retention="keep"';
    const preset = (value: string, sourceSection: string) => ({
      value,
      source: "explicit",
      sourceSection,
    });
    for (const data of [
      [cli, cases],
      [cli, overrides, cases, 'codex-reasoning-effort="high"\nruns=3'],
    ]) {
      await writeFile(join(cwd, "test.toml"), data.join("\n"));
      const args = ["doctor", "config", "--config=test.toml"];
      const text = await invoke(cwd, ...args);
      const json = await invoke(cwd, ...args, "--json");
      for (const result of [text, json]) expect(result).toMatchObject({ status: 0, err: "" });
      const output = text.out.split("\n[codex-bench]\n")[1]!;
      expect(output).toMatch(/session-retention\s+delete \(preset \[cli\]\)/);
      expect(output).toContain("cases · pairs 2 · warm-ups 2 · measured 6 · total 8");
      const { sections } = JSON.parse(json.out).configuration;
      const bench = sections["codex-bench"];
      expect(bench.workload).toEqual({ pairs: 2, warmups: 2, measured: 6, total: 8 });
      expect(bench.effective["session-retention"]).toEqual(preset("delete", "cli"));
      if (data.includes(overrides)) {
        expect(output).toMatch(/codex-reasoning-effort\s+high \(preset \[codex-bench\]\)/);
        expect(bench.effective["codex-provider"]).toEqual(preset("openai", "cli"));
        expect(bench.effective["codex-reasoning-effort"]).toEqual(preset("high", "codex-bench"));
        expect(sections.cli.effective["codex-reasoning-effort"]).toEqual(preset("low", "cli"));
        expect(sections.interactive.effective["codex-reasoning-effort"]).toEqual(
          preset("medium", "interactive"),
        );
        expect(sections.interactive.effective["session-retention"]).toEqual(
          preset("keep", "interactive"),
        );
      } else {
        expect(output).toMatch(/codex-reasoning-effort\s+inherited/);
        expect(bench.effective["codex-reasoning-effort"]).toEqual({
          value: null,
          source: "inherited",
        });
      }
    }
    expect(launches).not.toHaveBeenCalled();
  }));

test("dedicated views agree on conflicts, definition sites and failures without positions", () =>
  withTempFixtureDir("doctor-issues", async (cwd) => {
    const path = join(cwd, "test.toml");
    async function report(data: string | Uint8Array) {
      await writeFile(path, data);
      const args = ["--config", "test.toml", "doctor", "config"];
      const json = await invoke(cwd, ...args, "--json");
      const text = await invoke(cwd, ...args);
      for (const result of [json, text]) expect(result).toMatchObject({ status: 2, err: "" });
      const config = JSON.parse(json.out).configuration;
      expect(config.issueCount).toBe(1);
      expect(
        config.sources.find((s: { source: string }) => s.source === "explicit"),
      ).not.toHaveProperty("parsed");
      expect(text.out).toContain("1 issue · 1 action");
      const [issue] = config.issues;
      expect(text.out).toContain(issue.code + "  " + issue.scope);
      for (const { line, column } of issue.locations ?? [])
        expect(text.out).toContain(line + ":" + column);
      return { config, issue, output: text.out };
    }
    using launches = blockInspectionLaunches();
    for (const key of ["codex-provider", "codex-reasoning-effort", "session-retention"]) {
      for (const section of ["cli", "interactive", "codex-bench"]) {
        const { config, issue, output } = await report("[" + section + "]\n" + key + "=false");
        expect(issue).toMatchObject({
          source: "explicit",
          section,
          keys: [key],
          lines: [2],
          scope: section === "cli" ? "shared" : "command",
        });
        expect(config.sections[section].status).toBe("invalid");
        if (section === "cli") {
          expect(config.sections.interactive.status).toBe("blocked");
          expect(config.sections["codex-bench"].status).toBe("blocked");
          expect(output).toContain("[codex-bench]  blocked");
        } else {
          expect(config.sections.cli.status).toBe("valid");
        }
      }
    }
    const overridden = await report(
      '[cli]\nsession-retention=false\n[codex-bench]\nsession-retention="keep"',
    );
    expect(overridden.config.sections["codex-bench"].status).toBe("blocked");
    expect(launches).not.toHaveBeenCalled();
    const conflict = await report('[codex-bench]\ncodex-speed=["fast"]\ncase=["A=Fast"]');
    expect(conflict.issue).toMatchObject({
      code: "CONFIG_OPTION_CONFLICT",
      keys: ["codex-speed", "case"],
      lines: [2, 3],
    });
    expect(conflict.issue.action).not.toContain("codex-model");
    expect(conflict.output).toContain(conflict.issue.path);
    expect(conflict.output).toContain("preset    " + conflict.issue.path);
    expect(conflict.output).toContain(conflict.issue.action);
    expect(conflict.output).toMatch(/2:1\s+codex-speed\s+3:1\s+case/);
    expect(conflict.config.sections["codex-bench"]).toEqual({ status: "invalid", effective: null });
    expect(conflict.config.sections.interactive.status).toBe("valid");
    const helper = await report(
      '[cli]\ncolor-theme="dark"\nno-color=true\npath-style="absolute"\ncodex-speed="inherit"\n[codex-bench]\ncase=["model-a=inherit"]',
    );
    expect(helper.issue.scope).toBe("helper");
    expect(helper.output).toContain("helper · preset · ");
    expect(helper.config.sections.cli).toEqual({
      status: "invalid",
      effective: {
        "color-theme": { value: "dark", source: "explicit", sourceSection: "cli" },
        "no-color": { value: true, source: "explicit", sourceSection: "cli" },
        "path-style": { value: "absolute", source: "explicit", sourceSection: "cli" },
      },
    });
    expect(helper.config.sections.interactive).toEqual({ status: "blocked", effective: null });
    expect(helper.config.sections["codex-bench"].status).toBe("valid");
    expect(helper.output).toMatch(
      /\[cli\]  invalid\s+color-theme\s+dark \(preset \[cli\]\)\s+no-color\s+true \(preset \[cli\]\)\s+path-style\s+absolute \(preset \[cli\]\)\s+\[interactive\]  blocked\s+\[codex-bench\]\s+case\s+model-a=inherit \(preset \[codex-bench\]\)/,
    );
    const global = await report('[cli]\ncolor-theme="light"\nwrong=true');
    expect(global.config.sections.cli.effective).toBeNull();
    expect(global.output).not.toContain("light");
    const unknown = await report("[rename.batch]");
    expect(unknown.issue.action).toContain("command-specific choices");
    expect(unknown.output).toContain("Loaded files");
    expect(unknown.output).toContain("validation errors");
    expect(unknown.output).not.toContain("Failed selections");
    const duplicate = await report("a=1\na=2");
    for (const failed of [global, duplicate]) {
      for (const section of Object.values(failed.config.sections)) {
        expect(section).toMatchObject({ effective: null });
      }
      expect(failed.output).not.toMatch(/\(default\)|\[cli\]\)|\[interactive\]\)|Uses \[cli\]/);
    }
    expect(duplicate.issue.locations).toEqual([
      { line: 1, column: 1 },
      { line: 2, column: 1 },
    ]);
    expect(duplicate.config.sections.interactive.status).toBe("blocked");
    expect(duplicate.output).toContain("Failed selections");
    expect(duplicate.output).toContain("[interactive]  blocked");
    const invalid = await report('[interactive]\ncodex-speed="private-value"');
    expect(invalid.issue.locations).toEqual([{ line: 2, column: 13 }]);
    expect(invalid.output).not.toContain("private-value");
    const decode = await report(new Uint8Array([255]));
    expect(decode.issue.code).toBe("CONFIG_INVALID_UTF8");
    expect(decode.issue).not.toHaveProperty("locations");
    expect(decode.output).not.toContain("1:1");
  }));

test.skipIf(process.platform === "win32")(
  "shared selections follow the explicit owner across links and retain a single masked conflict",
  () =>
    withTempFixtureDir("doctor-owners", async (root) => {
      const cwd = join(root, "work");
      const user = join(cwd, "profile");
      await mkdir(user, { recursive: true });
      const project = join(cwd, "cdx-chores.json");
      await writeFile(project, '{"cli":{"color-theme":"dark"}}');
      await link(project, join(user, "cdx-chores.json"));
      await symlink(project, join(cwd, "preset.json"));
      const input = { cwd, mode: "combined", env: { XDG_CONFIG_HOME: user } } as const;
      const inspect = async (path: string) => {
        const load = await loader.loadConfiguration({ ...input, path });
        return resolveConfiguration(load);
      };
      const shared = await inspect("preset.json");
      const { sources } = configurationReport(shared, "json");
      expect(sources).toMatchObject([
        {
          source: "user",
          state: "shared",
          sharedWith: "explicit",
          role: "user",
          validation: "valid",
        },
        {
          source: "project",
          state: "shared",
          sharedWith: "explicit",
          role: "project",
          validation: "valid",
        },
        { source: "explicit", state: "selected", role: "preset", validation: "valid" },
      ]);
      expect(sources[2]).not.toHaveProperty("sharedWith");
      const rows = describeDiscovery(configurationReport(shared, "text")).loaded;
      expect(rows.map((row) => row.note)).toEqual(["shared with Preset", "shared with Preset", ""]);

      await link(project, join(user, "cdx-chores.jsonc"));
      await link(project, join(root, "private.toml"));
      const conflict = await inspect("../private.toml");
      const report = configurationReport(conflict, "json");
      expect(report.sources.map((s) => s.validation)).toEqual(["invalid", "invalid", "invalid"]);
      expect(report.issueCount).toBe(1);
      expect(report.issues[0]).toMatchObject({
        code: "CONFIG_FORMAT_CONFLICT",
        scope: "file",
        source: "explicit",
      });
      expect(report.issues[0]?.message).toContain("<external> (toml)");
      expect(report.issues[0]?.message).toContain("cdx-chores.jsonc (jsonc)");
      expect(report.issues[0]?.message).toContain("cdx-chores.json (json)");
      expect(JSON.stringify(report)).not.toMatch(/private\.toml|doctor-owners/);
      const text = describeDiscovery(configurationReport(conflict, "text"));
      expect(text.loaded).toHaveLength(0);
      expect(text.failed).toHaveLength(3);
    }),
);

test("startup combines three sources and isolates a reserved file only on request", () =>
  withTempFixtureDir("doctor-combined", async (cwd) => {
    const user = join(cwd, "profile");
    await mkdir(user);
    const inspect = async (...flags: string[]) => {
      const result = await invoke(cwd, "doctor", ...flags, "config", "--json");
      expect(result).toMatchObject({ status: 0, err: "" });
      return JSON.parse(result.out).configuration;
    };
    await writeFile(join(cwd, "prefs.json"), '{"codex-bench":{"runs":7}}');
    const empty = await inspect("--config=prefs.json");
    expect(empty.mode).toBe("combined");
    expect(empty.sources).toMatchObject([
      { state: "missing" },
      { state: "missing" },
      { role: "preset" },
    ]);
    const display = async (...flags: string[]) =>
      (await invoke(cwd, "doctor", "config", ...flags)).out;
    for (const [flags, mode, label] of [
      [[], "automatic", "automatic"],
      [["--no-config"], "disabled", "disabled"],
      [["--config=prefs.json"], "combined", "combined (automatic + explicit)"],
      [["--no-auto-config", "--config=prefs.json"], "explicit", "explicit (automatic skipped)"],
    ] as const) {
      const report = await inspect(...flags);
      expect(report.mode).toBe(mode);
      for (const source of report.sources) {
        expect(source).not.toHaveProperty("sharedWith");
        if (source.source === "explicit") continue;
        expect(source).not.toHaveProperty("role");
        expect(source.state).toBe(
          mode === "combined" || mode === "automatic" ? "missing" : "skipped",
        );
      }
      const output = await display(...flags);
      expect(
        output
          .split("\n")
          .find((row) => row.includes("Discovery"))
          ?.trim()
          .replace(/ +/g, " "),
      ).toBe("Discovery " + label);
      if (mode === "combined" || mode === "explicit")
        expect(output).toMatch(/Preset\s+\.\S*prefs.json/);
    }
    await writeFile(
      join(user, "cdx-chores.toml"),
      '[codex-bench]\nruns=2\nsession-retention="archive"',
    );
    await writeFile(join(cwd, "cdx-chores.jsonc"), '{"codex-bench":{"runs":4,"compact":true}}');
    await writeFile(join(cwd, "cdx-chores.json"), "{}");
    const text = await display("--config=prefs.json");
    expect(text).toContain("7 (preset [codex-bench])");
    expect(text).toContain("true (project [codex-bench])");
    expect(text).toContain("archive (user [codex-bench])");
    expect(text).toMatch(/User root\s+[%$]XDG_CONFIG_HOME/);
    expect(text).toMatch(/Shadowed files\s+Project\s+\.\S*cdx-chores\.json\b/);
    expect(text).toMatch(/Loaded files\s+User\s+\S+\s+Project\s+\S+\s+Preset\s+\S+/);
    const combined = await inspect("--config", "prefs.json");
    expect(combined.mode).toBe("combined");
    expect(combined.sources).toMatchObject([
      { role: "user" },
      { role: "project" },
      { role: "preset" },
    ]);
    expect(combined.sections["codex-bench"].effective).toMatchObject({
      runs: { value: 7, source: "explicit" },
      compact: { value: true, source: "project" },
      "session-retention": { value: "archive", source: "user" },
    });
    const promoted = await inspect("--config", "profile/cdx-chores.toml");
    const userText = await display("--config", "profile/cdx-chores.toml");
    expect(userText).toContain("2 (explicit-user [codex-bench])");
    expect(userText).toMatch(/User\s+\S+ · shared with Explicit User\n/);
    expect(userText).toMatch(/\n  Explicit User\s+\S+cdx-chores\.toml/);
    expect(promoted.sources).toMatchObject([
      { role: "user", state: "shared", sharedWith: "explicit" },
      { role: "project", state: "selected" },
      { role: "explicit-user", state: "selected" },
    ]);
    expect(promoted.sections["codex-bench"].effective.runs).toMatchObject({
      value: 2,
      source: "explicit",
    });
    const project = await inspect("--config=cdx-chores.jsonc");
    const projectText = await display("--config=cdx-chores.jsonc");
    expect(projectText).toContain("4 (explicit-project [codex-bench])");
    expect(project.sections["codex-bench"].effective.runs).toEqual({
      source: "explicit",
      sourceSection: "codex-bench",
      value: 4,
    });
    expect(projectText).toMatch(/Project\s+\S+ · shared with Explicit Project\n/);
    expect(projectText).toMatch(/\n  Explicit Project\s+\.\S*cdx-chores\.jsonc/);
    expect(project.mode).toBe("combined");
    expect(project.sources[1].selected.alias).toBe(project.sources[2].selected.alias);
    expect(project.sources[2].role).toBe("explicit-project");
    expect(project.sources[1].sharedWith).toBe("explicit");
    const isolated = await inspect("--no-auto-config", "--config=cdx-chores.jsonc");
    expect(isolated.mode).toBe("explicit");
    expect(isolated.sources).toMatchObject([
      { state: "skipped" },
      { state: "skipped" },
      { role: "preset" },
    ]);
    expect(isolated.sections["codex-bench"].effective["session-retention"].value).toBe("keep");
  }));
