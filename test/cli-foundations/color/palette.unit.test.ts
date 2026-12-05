import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { readFixedGhosttyTheme } from "../../../src/cli/ghostty/configuration";
import { launchOptions, launchDirectories } from "../../../src/cli/ghostty/launch";
import { applyGhosttyConfiguration } from "../../../src/cli/ghostty/palette";
import { createCapturedRuntime } from "../../helpers/cli-test-utils";

import { ghosttyLaunchHint, resolveCliPalette } from "../../../src/cli/palette";

test("fixed Ghostty backgrounds follow root, include and theme precedence", async () => {
  const home = mkdtempSync(join(tmpdir(), "cli-ghostty-"));
  const env = { HOME: home, GHOSTTY_RESOURCES_DIR: join(home, "resources") };
  const write = (file: string, value: string) => {
    const path = join(home, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, value);
    return path;
  };
  const read = (
    launch: Parameters<typeof readFixedGhosttyTheme>[0],
    platform: NodeJS.Platform = "darwin",
  ) => readFixedGhosttyTheme(launch, env, platform, AbortSignal.timeout(2000));
  try {
    write("resources/themes/Example", "background = #010101");
    write(".config/ghostty/themes/Example", "background = #ffffff");
    write(".config/ghostty/config", "background = #000000");
    write(".config/ghostty/config.ghostty", "background = #ffffff");
    expect(await read({ defaults: true }, "linux")).toBe("light");
    write(
      "Library/Application Support/com.mitchellh.ghostty/config.ghostty",
      "background = #000001",
    );
    expect(await read({ defaults: true })).toBe("dark");
    expect(
      await readFixedGhosttyTheme(
        { defaults: true },
        { ...env, CFFIXED_USER_HOME: join(home, "separate") },
        "darwin",
        AbortSignal.timeout(2000),
      ),
    ).toBe("light");
    write(
      "Library/Application Support/com.mitchellh.ghostty/config.ghostty",
      "background = #ffffff\nconfig-file = ~/.config/ghostty/config",
    );
    expect(await read({ defaults: true })).toBe("dark");
    const config = write(
      "custom",
      "theme = Example\nconfig-file = ?missing\nconfig-file = one\nconfig-file = two",
    );
    write("one", "config-file = deep");
    write("two", "background = #ffffff");
    write("deep", "background = #000000");
    expect(await read({ config })).toBe("dark");
    write("custom", "theme = Example");
    expect(await read({ config })).toBe("light");
    write("custom", "theme = light:Example,dark:Other\nbackground = #ffffff");
    expect(await read({ config })).toBeUndefined();
    write("custom", "config-file = custom");
    expect(await read({ config })).toBeUndefined();
    write("custom", "theme = missing");
    expect(await read({ config })).toBeUndefined();
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("Ghostty config validation rejects repeated includes even when a background is available", async () => {
  const home = mkdtempSync(join(tmpdir(), "cli-ghostty-includes-"));
  const config = join(home, "config");
  const read = () =>
    readFixedGhosttyTheme({ config }, { HOME: home }, "darwin", AbortSignal.timeout(2000));
  try {
    writeFileSync(config, "background = #ffffff\nconfig-file = ?missing\nconfig-file = missing");
    expect(await read()).toBeUndefined();
    writeFileSync(config, "config-file = ?~/light\nconfig-file = dark\nconfig-file = light");
    writeFileSync(join(home, "light"), "background = #ffffff");
    writeFileSync(join(home, "dark"), "background = #000000");
    expect(await read()).toBeUndefined();
    writeFileSync(config, "config-file = light\nconfig-file = dark");
    writeFileSync(join(home, "light"), "background = #ffffff\nconfig-file = nested");
    writeFileSync(join(home, "nested"), "config-file = light\nconfig-file = tail");
    writeFileSync(join(home, "tail"), "background = #090909");
    expect(await read()).toBeUndefined();
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("configuration ownership requires a supported launch and identifiable directories", () => {
  expect(launchOptions([])).toEqual({ defaults: true });
  expect(launchOptions(["--config-default-files=false", "--config-file=/custom dark"])).toEqual({
    config: "/custom dark",
  });
  for (const args of [
    ["--config-file=/dark"],
    ["--config-default-files=false"],
    ["--config-default-files=false", "--config-file=relative"],
    ["--theme=Day"],
  ])
    expect(launchOptions(args)).toBeUndefined();
  expect(
    launchDirectories(
      ["HOME=/owner", "XDG_CONFIG_HOME=/custom dir", "UNRELATED=ignored"],
      "/bundle",
    ),
  ).toEqual({ HOME: "/owner", XDG_CONFIG_HOME: "/custom dir", GHOSTTY_RESOURCES_DIR: "/bundle" });
  for (const entries of [
    [],
    ["HOME=/owner", "HOME=/other"],
    ["HOME=/owner", "XDG_CONFIG_HOME=relative"],
  ])
    expect(launchDirectories(entries, "/bundle")).toBeUndefined();
});

test("Ghostty lookup yields to stronger palettes and abandons failed or late reads", async () => {
  const keys = [
    "TERM_PROGRAM",
    "GHOSTTY_BIN_DIR",
    "GHOSTTY_SURFACE_ID",
    "SSH_CONNECTION",
    "SSH_TTY",
    "TMUX",
    "STY",
  ];
  const original = keys.map((key) => process.env[key]);
  const { runtime } = createCapturedRuntime();
  runtime.stdin = Object.assign(new PassThrough(), { isTTY: true }) as unknown as NodeJS.ReadStream;
  try {
    for (const key of keys) delete process.env[key];
    Object.assign(process.env, {
      TERM_PROGRAM: "ghostty",
      GHOSTTY_BIN_DIR: "/bin",
      GHOSTTY_SURFACE_ID: "test",
    });
    let calls = 0;
    const read = async () => {
      calls++;
      return "light" as const;
    };
    for (const origin of ["explicit", "detected", "ghostty-launch-hint"] as const) {
      runtime.palette = { origin, theme: "dark" };
      await applyGhosttyConfiguration(runtime, read);
      expect(runtime.palette).toEqual({ origin, theme: "dark" });
    }
    runtime.palette = resolveCliPalette();
    process.env.SSH_CONNECTION = "remote";
    await applyGhosttyConfiguration(runtime, read);
    delete process.env.SSH_CONNECTION;
    expect(calls).toBe(0);
    const home = mkdtempSync(join(tmpdir(), "ghostty-fallback-"));
    try {
      const config = join(home, "config");
      for (const content of [
        "background = #ffffff\nconfig-file = missing",
        "bad syntax\nbackground = #ffffff",
        "#".repeat(256 * 1024 + 1),
      ]) {
        writeFileSync(config, content);
        await applyGhosttyConfiguration(runtime, (_bin, platform, signal) =>
          readFixedGhosttyTheme({ config }, { HOME: home }, platform, signal),
        );
        expect(runtime.palette).toEqual(resolveCliPalette());
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
    await applyGhosttyConfiguration(runtime, async () => undefined);
    await applyGhosttyConfiguration(runtime, async () => {
      throw new Error("process table unavailable");
    });
    const late = Promise.withResolvers<"light">();
    await applyGhosttyConfiguration(runtime, () => late.promise);
    late.resolve("light");
    await late.promise;
    expect(runtime.palette).toEqual(resolveCliPalette());
    await applyGhosttyConfiguration(runtime, read);
    expect(runtime.palette).toEqual({ origin: "ghostty-configuration", theme: "light" });
  } finally {
    keys.forEach((key, i) => {
      if (original[i] === undefined) delete process.env[key];
      else process.env[key] = original[i];
    });
  }
});

test.each([
  [undefined, undefined, "dark", "fallback"],
  ["auto", undefined, "dark", "fallback"],
  ["auto", "light", "light", "detected"],
  ["auto", "dark", "dark", "detected"],
  ["light", "dark", "light", "explicit"],
  ["dark", "light", "dark", "explicit"],
] as const)("resolves %s with %s evidence", (choice, detected, theme, origin) => {
  expect(resolveCliPalette(choice, detected)).toEqual({
    theme,
    origin,
  });
});

test("only a configured local Ghostty shell supplies a launch hint", () => {
  const env = { TERM_PROGRAM: "ghostty", CDX_CHORES_GHOSTTY_LAUNCH_HINT: "light" };
  expect(ghosttyLaunchHint(env)).toBe("light");
  expect(ghosttyLaunchHint({ ...env, CDX_CHORES_GHOSTTY_LAUNCH_HINT: "dark" })).toBe("dark");
  for (const value of [undefined, "", "auto", "Light", "dark "]) {
    expect(ghosttyLaunchHint({ ...env, CDX_CHORES_GHOSTTY_LAUNCH_HINT: value })).toBeUndefined();
  }
  for (const context of [
    { TERM_PROGRAM: "iTerm.app" },
    { TMUX: "1" },
    { STY: "1" },
    { SSH_TTY: "tty" },
    { SSH_CONNECTION: "remote" },
  ]) {
    expect(ghosttyLaunchHint({ ...env, ...context })).toBeUndefined();
  }
});

test("the Ghostty launch hint yields to an explicit palette and a supplied theme", () => {
  expect(resolveCliPalette("auto", undefined, "light")).toEqual({
    theme: "light",
    origin: "ghostty-launch-hint",
  });
  expect(resolveCliPalette("auto", "dark", "light")).toEqual({ theme: "dark", origin: "detected" });
  expect(resolveCliPalette("dark", undefined, "light")).toEqual({
    theme: "dark",
    origin: "explicit",
  });
});
