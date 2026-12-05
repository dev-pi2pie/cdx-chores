import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { readFixedGhosttyTheme } from "../../../src/cli/ghostty/configuration";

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
