import { expect, test } from "bun:test";
import { fixedProfileTheme, readItermProfile } from "../../../src/cli/doctor/iterm-profile";
import { createActionTestRuntime } from "../../helpers/cli-action-test-utils";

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

test("selects the exact saved iTerm2 profile and uses sRGB at source precision", () => {
  const xml = preferences(profile("Name", 117 / 255) + profile(" Name ", 118 / 255));
  expect(fixedProfileTheme(xml, "Name")).toBe("dark");
  expect(fixedProfileTheme(xml, " Name ")).toBe("light");
  expect(fixedProfileTheme(xml, "missing")).toBeUndefined();
});

test("declines ambiguous profiles, unresolved variants and unsupported settings", () => {
  const light = profile("day", 1);
  for (const xml of [
    preferences(light + profile("day", 0)),
    preferences(profile("day", 0, "<key>Use Separate Colors for Light and Dark Mode</key><true/>")),
    preferences(profile("day", 1.5)),
    preferences(profile("day", 0.46, "", "Calibrated")),
    preferences(light, "<key>LoadPrefsFromCustomFolder</key><true/>"),
    preferences(light, "<key>DynamicProfilesPath</key><string>/custom</string>"),
  ])
    expect(fixedProfileTheme(xml, "day")).toBeUndefined();
});

const env = { TERM_PROGRAM: "iTerm.app", ITERM_SESSION_ID: "session", ITERM_PROFILE: "day" };
function terminal() {
  const { runtime } = createActionTestRuntime();
  runtime.platform = "darwin";
  Object.assign(runtime.stdout, { isTTY: true });
  return runtime;
}

test("reads the launch suite only in a local iTerm2 session", async () => {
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
    expect(
      await readItermProfile(terminal(), { ...options, env: { ...env, ...vars } }),
    ).toBeUndefined();
  }
  expect(await readItermProfile(terminal(), { ...options, host: "linux" })).toBeUndefined();
  expect(calls).toHaveLength(0);
  expect(await readItermProfile(terminal(), options)).toBe("light");
  expect(calls).toContainEqual(["/usr/bin/defaults", "export", "com.googlecode.iterm2", "-"]);
  dynamic = "another-profile.json\n";
  expect(
    await readItermProfile(terminal(), {
      ...options,
      env: { ...env, IT2_SUITE: "com.example.suite" },
    }),
  ).toBeUndefined();
  expect(calls).toContainEqual(["/usr/bin/defaults", "export", "com.example.suite", "-"]);
});

test("releases both iTerm2 reads on failure, timeout and interruption", async () => {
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
      await expect(pending).rejects.toThrow("Operation cancelled.");
    } else {
      expect(await pending).toBeUndefined();
    }
    expect(signals).toHaveLength(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(process.listenerCount("SIGINT")).toBe(listeners);
  }
});
