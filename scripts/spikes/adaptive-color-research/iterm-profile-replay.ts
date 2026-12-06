// Replay saved profiles with Bun. All preference reads use sample data.
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { isDeepStrictEqual } from "node:util";
import {
  fixedProfileTheme,
  readItermProfile,
} from "../../../src/cli/terminal-theme/iterm2-profile";

function profile(name: string, value: number, options = "", colorSpace = "sRGB") {
  return `<dict>
    <key>Name</key><string>${name}</string>
    <key>Background Color</key><dict>
      <key>Color Space</key><string>${colorSpace}</string>
      <key>Red Component</key><real>${value}</real>
      <key>Green Component</key><real>${value}</real>
      <key>Blue Component</key><real>${value}</real>
    </dict>${options}
  </dict>`;
}

function preferences(profiles: string, settings = "") {
  return `<plist version="1.0">
    <dict>${settings}<key>New Bookmarks</key>
      <array>${profiles}</array>
    </dict>
  </plist>`;
}

function profilePrecision() {
  const xml = preferences(profile("Name", 117 / 255) + profile(" Name ", 118 / 255));
  assert.equal(fixedProfileTheme(xml, "Name"), "dark");
  assert.equal(fixedProfileTheme(xml, " Name "), "light");
  assert.equal(fixedProfileTheme(xml, "missing"), undefined);
}

function unsupportedProfiles() {
  const light = profile("day", 1);
  for (const xml of [
    preferences(light + profile("day", 0)),
    preferences(profile("day", 0, "<key>Use Separate Colors for Light and Dark Mode</key><true/>")),
    preferences(profile("day", 1.5)),
    preferences(profile("day", 0.46, "", "Calibrated")),
    preferences(light, "<key>LoadPrefsFromCustomFolder</key><true/>"),
    preferences(light, "<key>DynamicProfilesPath</key><string>/custom</string>"),
  ])
    assert.equal(fixedProfileTheme(xml, "day"), undefined);
}

const env = { TERM_PROGRAM: "iTerm.app", ITERM_SESSION_ID: "session", ITERM_PROFILE: "day" };

function terminal() {
  return {
    cwd: process.cwd(),
    now: () => new Date(),
    platform: "darwin" as const,
    colorEnabled: true,
    displayPathStyle: "relative" as const,
    stdin: process.stdin,
    stdout: Object.assign(new PassThrough(), { isTTY: true }),
    stderr: process.stderr,
  };
}

async function launchSuite() {
  const calls: string[][] = [];
  let dynamic = "";
  const read = async (file: string, args: string[]) => {
    calls.push([file, ...args]);
    return file === "/bin/ls" ? dynamic : preferences(profile("day", 1));
  };
  const options = { host: "darwin" as const, read, env };
  for (const vars of [
    { IT2_SUITE: "../wrong" },
    { IT2_SUITE: "iterm2.suite" },
    { SSH_TTY: "remote" },
    { TMUX: "mux" },
    { STY: "screen" },
    { ITERM_PROFILE: "" },
  ]) {
    assert.equal(
      await readItermProfile(terminal(), { ...options, env: { ...env, ...vars } }),
      undefined,
    );
  }
  assert.equal(await readItermProfile(terminal(), { ...options, host: "linux" }), undefined);
  assert.equal(calls.length, 0);
  assert.equal(await readItermProfile(terminal(), options), "light");
  assert.ok(
    calls.some((call) =>
      isDeepStrictEqual(call, ["/usr/bin/defaults", "export", "com.googlecode.iterm2", "-"]),
    ),
  );
  dynamic = "another-profile.json\n";
  assert.equal(
    await readItermProfile(terminal(), {
      ...options,
      env: { ...env, IT2_SUITE: "com.example.suite" },
    }),
    undefined,
  );
  assert.ok(
    calls.some((call) =>
      isDeepStrictEqual(call, ["/usr/bin/defaults", "export", "com.example.suite", "-"]),
    ),
  );
}

async function cancelReads() {
  const listeners = process.listenerCount("SIGINT");
  for (const outcome of ["missing", "failed", "timeout", "interrupt"]) {
    const signals: AbortSignal[] = [];
    const read = (file: string, _args: string[], signal: AbortSignal): Promise<string> => {
      signals.push(signal);
      if (
        (outcome === "failed" && file === "/usr/bin/defaults") ||
        (outcome === "missing" && file === "/bin/ls")
      )
        return Promise.reject(new Error("unavailable"));
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), { once: true }),
      );
    };
    const pending = readItermProfile(terminal(), { host: "darwin", env, read });
    if (outcome === "interrupt") {
      process.emit("SIGINT");
      await assert.rejects(pending, /Operation cancelled\./);
    } else {
      assert.equal(await pending, undefined);
    }
    assert.equal(signals.length, 2);
    assert.equal(
      signals.every((signal) => signal.aborted),
      true,
    );
    assert.equal(process.listenerCount("SIGINT"), listeners);
  }
}

profilePrecision();
unsupportedProfiles();
await launchSuite();
await cancelReads();
console.log("iTerm2 profile selection and cancellation passed.");
