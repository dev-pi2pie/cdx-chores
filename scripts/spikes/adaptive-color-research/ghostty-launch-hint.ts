// Generate disposable Ghostty theme files for the CLI's opt-in palette hint.
import { copyFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const marker = "CDX_CHORES_GHOSTTY_LAUNCH_HINT";

function prepareFixture(fixedTheme: boolean): string {
  const directory = mkdtempSync(join(tmpdir(), "ghostty-launch-hint-"));
  const themePath = (scheme: string) => join(directory, scheme + ".theme");
  for (const scheme of ["light", "dark"] as const) {
    const foreground = scheme === "light" ? "#00ff00" : "#ff00ff";
    writeFileSync(
      themePath(scheme),
      [
        "background = #000000",
        "foreground = " + foreground,
        "env = " + marker + "=" + scheme,
        "",
      ].join("\n"),
    );
    writeFileSync(
      join(directory, scheme + ".config"),
      [
        "theme = " +
          (fixedTheme
            ? themePath(scheme)
            : "light:" + themePath("light") + ",dark:" + themePath("dark")),
        "window-theme = " + scheme,
        "macos-titlebar-style = native",
        "window-save-state = never",
        "quit-after-last-window-closed = true",
        "",
      ].join("\n"),
    );
  }
  copyFileSync(join(directory, "dark.config"), join(directory, "config"));
  return directory;
}

const args = process.argv.slice(2);
if (args[0] === "--prepare" && (args.length === 1 || (args.length === 2 && args[1] === "fixed"))) {
  console.log(prepareFixture(args[1] === "fixed"));
} else if (args.length === 0) {
  const value = process.env[marker];
  console.log(
    JSON.stringify({
      surfaceId: process.env.GHOSTTY_SURFACE_ID ?? null,
      launchHint: value === "light" || value === "dark" ? value : null,
    }),
  );
} else {
  throw new Error("Usage: node ghostty-launch-hint.ts [--prepare [fixed]]");
}
