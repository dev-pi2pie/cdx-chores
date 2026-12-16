import { expect, test } from "bun:test";
import { stripVTControlCharacters } from "node:util";
import { getDisplayWidth } from "../../../src/cli/text-display-width";
import { parseStructuredData } from "../../../src/structured-data";
import { discover } from "../../../src/cli/configuration/discovery";
import { renderConfigurationHealth } from "../../../src/cli/doctor/configuration/render";
import { configurationHealth } from "../../../src/cli/doctor/configuration/report";
import { resolveConfiguration } from "../../../src/cli/configuration/resolution";
import { showDoctorConfiguration } from "../../../src/cli/actions/doctor-config";
import { createActionTestRuntime } from "../../helpers/cli-action-test-utils";

test("combined inspection distinguishes absent roots, inaccessible paths and failed named files", async () => {
  const { evidence } = await discover(
    {
      mode: "combined",
      path: "absent.toml",
      cwd: "/work",
      platform: "linux",
      env: {},
      systemHome: () => undefined,
    },
    async () => "inaccessible",
  );
  const snapshot = resolveConfiguration({
    discovery: evidence,
    files: [
      { source: "project", alias: "./cdx-chores.toml", failure: { code: "inspection" } },
      { source: "explicit", alias: "./absent.toml", failure: { code: "unavailable" } },
    ],
  });
  const report = configurationHealth(snapshot, "json");
  expect(report.mode).toBe("combined");
  expect(report.sources).toMatchObject([
    { source: "user", state: "unavailable" },
    { source: "project", state: "inaccessible", role: "project", validation: "invalid" },
    { source: "explicit", state: "selected", role: "preset", validation: "invalid" },
  ]);
  expect(report.sources[0]).not.toHaveProperty("role");
  expect(report.issueCount).toBe(2);
  const { runtime, stdout } = createActionTestRuntime({ colorEnabled: false });
  runtime.configuration = snapshot;
  expect(showDoctorConfiguration(runtime)).toBe(2);
  expect(stdout.text).toContain("combined (automatic + explicit)");
  expect(stdout.text).toContain("User discovery unavailable");
  expect(stdout.text).toMatch(
    /Failed selections\s+Project\s+\.\/cdx-chores.toml\s+Preset\s+\.\/absent.toml/,
  );
});

test("Doctor reports platform-specific aliases and visible preferences without expanding a matrix", async () => {
  for (const platform of ["win32", "linux"] as const) {
    const windows = platform === "win32";
    const env = {
      HOME: "/private/user",
      USERPROFILE: "C:/private/user",
      APPDATA: "D:/private/app",
    };
    const { evidence } = await discover(
      { mode: "automatic", platform, env, cwd: windows ? "D:/work" : "/work" },
      async (path) => (path.includes("private") && path.endsWith(".json") ? "present" : "missing"),
      true,
    );
    const text = JSON.stringify({
      interactive: { "codex-model": "Model\u001b[31m\u202e", "codex-timeout": "60S" },
      "codex-bench": { "codex-model": ["A", "B"], "codex-speed": ["Fast", "Standard"] },
    });
    const alias = evidence.sources[0]!.selected!.alias;
    const snapshot = resolveConfiguration({
      discovery: evidence,
      files: [
        { source: "user", alias, format: "json", text, result: parseStructuredData(text, "json") },
      ],
    });
    const render = (json: boolean) => {
      const { runtime, stdout, expectNoStderr } = createActionTestRuntime({
        colorEnabled: false,
        displayPathStyle: "absolute",
      });
      runtime.configuration = snapshot;
      expect(showDoctorConfiguration(runtime, json)).toBe(0);
      expectNoStderr();
      for (const unsafe of ["private", "\u001b", "\u202e"])
        expect(stdout.text).not.toContain(unsafe);
      if (json) expect(stdout.text).toContain("XDG_CONFIG_HOME");
      else expect(stdout.text).not.toContain("XDG_CONFIG_HOME");
      if (windows) {
        expect(stdout.text).toContain("%USERPROFILE%");
        expect(stdout.text).toContain("%APPDATA%");
        expect(stdout.text).not.toContain("~/");
      } else {
        expect(stdout.text).toContain("~/.config");
        expect(stdout.text).not.toMatch(/USERPROFILE|APPDATA/);
      }
      return stdout.text;
    };
    const report = JSON.parse(render(true)).configuration;
    expect(report.sources[0]).not.toHaveProperty("parsed");
    expect(report.sections.interactive.effective["codex-model"].value).toBe(
      "Model\u001b[31m\u202e",
    );
    expect(report.sections.interactive.effective["codex-timeout"]).toEqual({
      value: "1m",
      source: "user",
      sourceSection: "interactive",
    });
    expect(Object.keys(report.sections)).toEqual(["cli", "interactive", "codex-bench"]);
    expect(report.sections["codex-bench"]).toMatchObject({
      selection: "matrix",
      workload: { pairs: 4, measured: 12, total: 16 },
    });
    const output = render(false);
    expect(output).toContain("Loaded files");
    expect(output).toContain("Shadowed files");
    expect(output).not.toContain("project · missing");
    expect(output).toContain("1m (user [interactive])");
    expect(output).toContain("matrix · pairs 4");
    expect(snapshot.sections.interactive.effective?.["codex-timeout"]?.value).toBe(60000);
  }
});

test("configuration wraps escaped paths, wide values and sources without dropping content", async () => {
  const { evidence } = await discover({
    mode: "explicit",
    path: "sub/測試-\u001bname.toml",
    platform: "linux",
    cwd: "/work",
    env: {},
  });
  const text =
    '[cli]\nsession-retention="delete"\n[interactive]\ncodex-model="模型模型-1234567890"';
  const snapshot = resolveConfiguration({
    discovery: evidence,
    files: [
      {
        source: "explicit",
        alias: evidence.sources.find((s) => s.source === "explicit")!.selected!.alias,
        text,
        format: "toml",
        result: parseStructuredData(text, "toml"),
      },
    ],
  });
  const render = (columns?: number) => {
    const { runtime, stdout } = createActionTestRuntime();
    Object.assign(stdout, { isTTY: true, columns });
    runtime.configuration = snapshot;
    showDoctorConfiguration(runtime);
    return stripVTControlCharacters(stdout.text);
  };
  const wide = render();
  expect(wide).toContain("./sub/測試-\\u001bname.toml");
  expect(wide).toContain("模型模型-1234567890 (preset [interactive])");
  expect(wide.split("[codex-bench]")[1]).toContain("delete (preset [cli])");
  const keyLine = wide.split("\n").find((line) => line.includes("模型模型"))!;
  const fit = getDisplayWidth(keyLine);
  expect(render(fit)).toContain(keyLine);
  for (const columns of [fit - 1, 23, 8]) {
    const narrow = render(columns);
    expect(narrow.split("\n").every((line) => getDisplayWidth(line) <= columns)).toBe(true);
    expect(narrow.replace(/\s/g, "")).toBe(wide.replace(/\s/g, ""));
  }
});

test("discovery keeps fields intact before moving notes and stacking long roles", async () => {
  const { evidence } = await discover(
    {
      mode: "combined",
      path: "cdx-chores.toml",
      cwd: "/work",
      platform: "linux",
      env: { HOME: "/home/test" },
      directoryId: async () => undefined,
    },
    async (path) => (path === "/work/cdx-chores.toml" ? "present" : "missing"),
  );
  const alias = "./cdx-chores.toml";
  Object.assign(evidence.sources[1]!, { state: "shared", sharedWith: "explicit" });
  const snapshot = resolveConfiguration({
    discovery: evidence,
    files: [
      {
        source: "explicit",
        alias,
        format: "toml",
        text: "",
        result: parseStructuredData("", "toml"),
      },
    ],
  });
  function render(columns: number, isTTY = true, json = false) {
    const { runtime, stdout } = createActionTestRuntime({ colorEnabled: true });
    Object.assign(stdout, { isTTY, columns });
    runtime.configuration = snapshot;
    expect(showDoctorConfiguration(runtime, json)).toBe(0);
    return stripVTControlCharacters(stdout.text);
  }
  const wide = render(120);
  expect(render(8, false)).toBe(wide);
  expect(render(8, true, true)).toBe(render(120, false, true));
  for (const [key, value, note] of [
    ["Discovery", "combined", "(automatic + explicit)"],
    ["Project", alias, "· shared with Explicit Project"],
    ["Explicit Project", alias, ""],
  ] as const) {
    const row = wide.split("\n").find((line) => line.startsWith("  " + key + " "))!;
    const base = row.slice(0, row.indexOf(value) + value.length);
    expect(row).toBe(base + (note ? " " + note : ""));
    expect(render(getDisplayWidth(row))).toContain(row + "\n");
    const compact = "  " + key + " " + value;
    if (note) {
      const full = compact + " " + note;
      expect(render(getDisplayWidth(full))).toContain(full + "\n");
      expect(render(getDisplayWidth(full) - 1)).toContain(base + "\n    " + note);
    }
    expect(render(getDisplayWidth(compact))).toContain(compact + "\n");
    expect(render(getDisplayWidth(compact) - 1)).toContain("  " + key + "\n    " + value);
  }
  for (const width of [34, 21, 8]) {
    const lines = render(width).split("\n");
    expect(lines.every((line) => getDisplayWidth(line) <= width)).toBe(true);
    expect(lines.join("").replace(/\s/g, "")).toBe(wide.replace(/\s/g, ""));
  }

  // Stress the renderer separately from the reserved filenames used by discovery.
  const health = configurationHealth(snapshot, "text");
  health.sources[1]!.selected = { alias: "./測試-\u001b.toml", format: "toml" };
  for (const view of ["summary", "details"] as const) {
    const display = (columns: number) => {
      const { runtime, stdout } = createActionTestRuntime({ colorEnabled: true });
      Object.assign(stdout, { isTTY: true, columns });
      renderConfigurationHealth(runtime, health, view);
      const output = stripVTControlCharacters(stdout.text);
      expect(output.split("\n").every((line) => getDisplayWidth(line) <= columns)).toBe(true);
      return output;
    };
    const path = "./測試-\\u001b.toml";
    const label = view === "summary" ? "Project:" : "Project ·";
    const base = "  " + label + " " + path;
    const note =
      view === "summary"
        ? "· shared with Explicit Project"
        : "· toml · shared with Explicit Project · valid";
    const row = base + " " + note;
    expect(display(getDisplayWidth(row))).toContain(row + "\n");
    expect(display(getDisplayWidth(row) - 1)).toContain(base + "\n    " + note);
    expect(display(getDisplayWidth(base))).toContain(base + "\n");
    expect(display(getDisplayWidth(base) - 1)).toContain("  " + label + "\n    " + path);
    if (view === "details") {
      const heading = "Configuration  healthy · combined";
      const explanation = "(automatic + explicit)";
      const full = heading + " " + explanation;
      expect(display(getDisplayWidth(full))).toContain(full + "\n");
      expect(display(getDisplayWidth(full) - 1)).toContain(full.replace("  ", " ") + "\n");
      expect(display(getDisplayWidth(full) - 2)).toContain(heading + "\n    " + explanation);
    }
  }
});

test("compact discovery distinguishes empty searches, unavailable roots and disabled files", async () => {
  for (const mode of ["empty", "unavailable", "xdg", "disabled"] as const) {
    const windows = mode === "xdg";
    const { evidence } = await discover(
      {
        mode: mode === "disabled" ? "disabled" : "automatic",
        platform: windows ? "win32" : "darwin",
        cwd: windows ? "D:/work" : "/work",
        env: windows
          ? { XDG_CONFIG_HOME: "C:/private/xdg" }
          : { HOME: mode === "unavailable" ? "" : "/private/user" },
        systemHome: () => undefined,
      },
      async () => "missing",
    );
    const snapshot = resolveConfiguration({ discovery: evidence, files: [] });
    const capture = () => createActionTestRuntime({ colorEnabled: false });
    const config = capture();
    config.runtime.configuration = snapshot;
    expect(showDoctorConfiguration(config.runtime)).toBe(0);
    const text = config.stdout.text;
    expect(text).toStartWith("cdx-chores doctor config\n\n0 issues · 0 actions\n");
    expect(text).not.toMatch(/private|missing|\]  valid/);
    expect(text).toContain("[interactive]\n  Uses [cli] helper settings");
    expect(text.indexOf("codex-model")).toBeLessThan(text.indexOf("codex-provider"));
    const render = (view: "summary" | "details") => {
      const { runtime, stdout } = capture();
      renderConfigurationHealth(runtime, configurationHealth(snapshot, "text"), view);
      return stdout.text;
    };
    const summary = render("summary");
    if (mode === "unavailable") {
      expect(text).toContain("User discovery unavailable");
      expect(text).toMatch(/Project\s+no config file/);
      expect(text).not.toMatch(/Files\s+none/);
      expect(summary).toContain("User discovery unavailable");
      expect(summary).toContain("Project: no config file");
      expect(summary).not.toContain("no config files");
    } else if (mode === "disabled") {
      expect(text).toMatch(/Files\s+skipped/);
      expect(summary).toContain("discovery disabled");
      const { runtime, stdout } = capture();
      Object.assign(stdout, { isTTY: true, columns: 26 });
      renderConfigurationHealth(runtime, configurationHealth(snapshot, "text"), "summary");
      expect(stdout.text).toContain("Configuration: healthy\n    · discovery disabled");
    } else {
      expect(text).toMatch(/Files\s+none/);
      expect(summary).toContain("healthy · no config files");
      if (windows) expect(text).toContain("%XDG_CONFIG_HOME%");
      else {
        const details = render("details");
        expect(details).toContain("XDG_CONFIG_HOME  missing");
        expect(details).toContain("Search order");
        expect(details).not.toContain("private");
      }
    }
  }
});
