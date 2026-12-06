// Replay Ghostty configuration and launch cases with Bun using temporary files.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { readFixedGhosttyTheme } from "../../../src/cli/terminal-theme/ghostty/configuration";
import { launchOptions, launchDirectories } from "../../../src/cli/terminal-theme/ghostty/launch";
import { readGhosttyConfiguration } from "../../../src/cli/terminal-theme/ghostty/reader";
import { ghosttyLaunchHint } from "../../../src/cli/terminal-theme/ghostty/hint";
import { resolveCliPalette } from "../../../src/cli/palette";

async function fixedBackgrounds() {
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
    assert.equal(await read({ defaults: true }, "linux"), "light");
    write(
      "Library/Application Support/com.mitchellh.ghostty/config.ghostty",
      "background = #000001",
    );
    assert.equal(await read({ defaults: true }), "dark");
    assert.equal(
      await readFixedGhosttyTheme(
        { defaults: true },
        { ...env, CFFIXED_USER_HOME: join(home, "separate") },
        "darwin",
        AbortSignal.timeout(2000),
      ),
      "light",
    );
    write(
      "Library/Application Support/com.mitchellh.ghostty/config.ghostty",
      "background = #ffffff\nconfig-file = ~/.config/ghostty/config",
    );
    assert.equal(await read({ defaults: true }), "dark");
    const config = write(
      "custom",
      "theme = Example\nconfig-file = ?missing\nconfig-file = one\nconfig-file = two",
    );
    write("one", "config-file = deep");
    write("two", "background = #ffffff");
    write("deep", "background = #000000");
    assert.equal(await read({ config }), "dark");
    write("custom", "theme = Example");
    assert.equal(await read({ config }), "light");
    write("custom", "theme = light:Example,dark:Other\nbackground = #ffffff");
    assert.equal(await read({ config }), undefined);
    write("custom", "config-file = custom");
    assert.equal(await read({ config }), undefined);
    write("custom", "theme = missing");
    assert.equal(await read({ config }), undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

async function repeatedIncludes() {
  const home = mkdtempSync(join(tmpdir(), "cli-ghostty-includes-"));
  const config = join(home, "config");
  const read = () =>
    readFixedGhosttyTheme({ config }, { HOME: home }, "darwin", AbortSignal.timeout(2000));
  try {
    writeFileSync(config, "background = #ffffff\nconfig-file = ?missing\nconfig-file = missing");
    assert.equal(await read(), undefined);
    writeFileSync(config, "config-file = ?~/light\nconfig-file = dark\nconfig-file = light");
    writeFileSync(join(home, "light"), "background = #ffffff");
    writeFileSync(join(home, "dark"), "background = #000000");
    assert.equal(await read(), undefined);
    writeFileSync(config, "config-file = light\nconfig-file = dark");
    writeFileSync(join(home, "light"), "background = #ffffff\nconfig-file = nested");
    writeFileSync(join(home, "nested"), "config-file = light\nconfig-file = tail");
    writeFileSync(join(home, "tail"), "background = #090909");
    assert.equal(await read(), undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

function launchArguments() {
  assert.deepEqual(launchOptions([]), { defaults: true });
  assert.deepEqual(launchOptions(["--config-default-files=false", "--config-file=/custom dark"]), {
    config: "/custom dark",
  });
  for (const args of [
    ["--config-file=/dark"],
    ["--config-default-files=false"],
    ["--config-default-files=false", "--config-file=relative"],
    ["--theme=Day"],
  ])
    assert.equal(launchOptions(args), undefined);
  assert.deepEqual(
    launchDirectories(
      ["HOME=/owner", "XDG_CONFIG_HOME=/custom dir", "UNRELATED=ignored"],
      "/bundle",
    ),
    { HOME: "/owner", XDG_CONFIG_HOME: "/custom dir", GHOSTTY_RESOURCES_DIR: "/bundle" },
  );
  for (const entries of [
    [],
    ["HOME=/owner", "HOME=/other"],
    ["HOME=/owner", "XDG_CONFIG_HOME=relative"],
  ])
    assert.equal(launchDirectories(entries, "/bundle"), undefined);
}

async function lookupDeadline() {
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
  const runtime = {
    cwd: process.cwd(),
    now: () => new Date(),
    platform: process.platform,
    colorEnabled: true,
    displayPathStyle: "relative" as const,
    stdout: process.stdout,
    stderr: process.stderr,
    stdin: Object.assign(new PassThrough(), { isTTY: true }) as unknown as NodeJS.ReadStream,
  };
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
    process.env.SSH_CONNECTION = "remote";
    assert.equal(await readGhosttyConfiguration(runtime, read), undefined);
    delete process.env.SSH_CONNECTION;
    assert.equal(calls, 0);
    const home = mkdtempSync(join(tmpdir(), "ghostty-fallback-"));
    try {
      const config = join(home, "config");
      for (const content of [
        "background = #ffffff\nconfig-file = missing",
        "bad syntax\nbackground = #ffffff",
        "#".repeat(256 * 1024 + 1),
      ]) {
        writeFileSync(config, content);
        assert.equal(
          await readGhosttyConfiguration(runtime, (_bin, platform, signal) =>
            readFixedGhosttyTheme({ config }, { HOME: home }, platform, signal),
          ),
          undefined,
        );
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
    assert.equal(await readGhosttyConfiguration(runtime, async () => undefined), undefined);
    assert.equal(
      await readGhosttyConfiguration(runtime, async () => {
        throw new Error("process table unavailable");
      }),
      undefined,
    );
    const late = Promise.withResolvers<"light">();
    assert.equal(await readGhosttyConfiguration(runtime, () => late.promise), undefined);
    late.resolve("light");
    await late.promise;
    assert.equal(await readGhosttyConfiguration(runtime, read), "light");
  } finally {
    keys.forEach((key, i) => {
      if (original[i] === undefined) delete process.env[key];
      else process.env[key] = original[i];
    });
  }
}

function launchHint() {
  const env = { TERM_PROGRAM: "ghostty", CDX_CHORES_GHOSTTY_LAUNCH_HINT: "light" };
  assert.equal(ghosttyLaunchHint(env), "light");
  assert.equal(ghosttyLaunchHint({ ...env, CDX_CHORES_GHOSTTY_LAUNCH_HINT: "dark" }), "dark");
  for (const value of [undefined, "", "auto", "Light", "dark "]) {
    assert.equal(ghosttyLaunchHint({ ...env, CDX_CHORES_GHOSTTY_LAUNCH_HINT: value }), undefined);
  }
  for (const context of [
    { TERM_PROGRAM: "iTerm.app" },
    { TMUX: "1" },
    { STY: "1" },
    { SSH_TTY: "tty" },
    { SSH_CONNECTION: "remote" },
  ]) {
    assert.equal(ghosttyLaunchHint({ ...env, ...context }), undefined);
  }
}

function palettePriority() {
  assert.deepEqual(resolveCliPalette("auto", undefined, "light"), {
    theme: "light",
    origin: "ghostty-launch-hint",
  });
  assert.deepEqual(resolveCliPalette("auto", "dark", "light"), {
    theme: "dark",
    origin: "detected",
  });
  assert.deepEqual(resolveCliPalette("dark", undefined, "light"), {
    theme: "dark",
    origin: "explicit",
  });
}

await fixedBackgrounds();
await repeatedIncludes();
launchArguments();
await lookupDeadline();
launchHint();
palettePriority();
console.log("Ghostty configuration, hints and lookup deadlines passed.");
