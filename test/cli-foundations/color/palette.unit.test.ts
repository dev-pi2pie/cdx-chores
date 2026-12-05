import { expect, test } from "bun:test";

import { ghosttyLaunchHint, resolveCliPalette } from "../../../src/cli/palette";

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
