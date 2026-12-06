import { execFile } from "node:child_process";
import { userInfo } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { XMLParser } from "fast-xml-parser";

import { CliError } from "../errors";
import { classifySrgb } from "./luminance";
import type { TerminalTheme } from "./reading";
import type { CliRuntime } from "../types";

const run = promisify(execFile);
const standardSuite = "com.googlecode.iterm2";

// In a defaults export each key is followed by its typed value.
interface PlistEntry {
  key?: { "#text": string }[];
  string?: { "#text": string }[];
  real?: { "#text": string }[];
  integer?: { "#text": string }[];
  true?: unknown;
  false?: unknown;
  dict?: PlistEntry[];
  array?: PlistEntry[];
}

function field(dict: PlistEntry[] | undefined, key: string) {
  const index = dict?.findIndex((entry) => entry.key?.[0]?.["#text"] === key) ?? -1;
  return index < 0 ? undefined : dict?.slice(index + 1).find((entry) => !("#text" in entry));
}

function component(color: PlistEntry[], key: string) {
  const entry = field(color, key);
  const value = entry?.real?.[0]?.["#text"] ?? entry?.integer?.[0]?.["#text"];
  return value?.trim() ? Number(value) : NaN;
}

export function fixedProfileTheme(xml: string, name: string): TerminalTheme | undefined {
  const parser = new XMLParser({ preserveOrder: true, parseTagValue: false, trimValues: false });
  const prefs: PlistEntry[] | undefined = parser
    .parse(xml)
    .find((entry: { plist?: unknown }) => entry.plist)
    ?.plist.find((entry: PlistEntry) => entry.dict)?.dict;
  const custom = field(prefs, "LoadPrefsFromCustomFolder");
  if ((custom && !("false" in custom)) || field(prefs, "DynamicProfilesPath")?.string?.length)
    return;
  const matches = field(prefs, "New Bookmarks")?.array?.filter(
    (profile) => field(profile.dict, "Name")?.string?.[0]?.["#text"] === name,
  );
  if (matches?.length !== 1) return;
  const profile = matches[0]?.dict;
  const paired = field(profile, "Use Separate Colors for Light and Dark Mode");
  if (paired && !("false" in paired)) return;
  const color = field(profile, "Background Color")?.dict;
  if (!color) return;
  if (field(color, "Alpha Component") && component(color, "Alpha Component") !== 1) return;
  const rgb = [
    component(color, "Red Component"),
    component(color, "Green Component"),
    component(color, "Blue Component"),
  ] as const;
  if (!rgb.every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) return;
  const space = field(color, "Color Space")?.string?.[0]?.["#text"];
  if (space !== "sRGB") {
    if (rgb.every((value) => value === 0)) return "dark";
    if (rgb.every((value) => value === 1)) return "light";
    return;
  }
  return classifySrgb(...rgb);
}

async function commandOutput(file: string, args: string[], signal: AbortSignal): Promise<string> {
  const result = run(file, args, {
    encoding: "utf8",
    signal,
    killSignal: "SIGKILL",
    maxBuffer: 2 * 1024 * 1024,
  });
  result.child.stdin?.end();
  return (await result).stdout;
}

export async function readItermProfile(
  runtime: CliRuntime,
  { env = process.env, host = process.platform, read = commandOutput } = {},
): Promise<TerminalTheme | undefined> {
  const profile = env.ITERM_PROFILE;
  if (
    runtime.platform !== "darwin" ||
    host !== "darwin" ||
    env.TERM_PROGRAM !== "iTerm.app" ||
    !profile ||
    !env.ITERM_SESSION_ID ||
    env.SSH_TTY ||
    env.SSH_CONNECTION ||
    env.TMUX ||
    env.STY ||
    ![runtime.stdin, runtime.stdout, runtime.stderr].some(
      (stream) => "isTTY" in stream && stream.isTTY,
    )
  )
    return;
  const suite = env.IT2_SUITE;
  if (
    suite !== undefined &&
    (!/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,200}$/u.test(suite) || /^iterm2(?:\.suite)?$/iu.test(suite))
  )
    return;
  const interrupt = new AbortController();
  const cancel = () =>
    interrupt.abort(
      new CliError("Operation cancelled.", { code: "PROCESS_CANCELLED", exitCode: 130 }),
    );
  process.once("SIGINT", cancel);
  const signal = AbortSignal.any([interrupt.signal, AbortSignal.timeout(300)]);
  try {
    const folder = join(
      userInfo().homedir,
      "Library/Application Support",
      suite ?? "iTerm2",
      "DynamicProfiles",
    );
    const [dynamic, preferences] = await Promise.all([
      read("/bin/ls", ["-A", folder], signal),
      read("/usr/bin/defaults", ["export", suite ?? standardSuite, "-"], signal),
    ]);
    // A dynamically loaded profile can share a saved profile's name.
    if (!dynamic) return fixedProfileTheme(preferences, profile);
  } catch {
    interrupt.signal.throwIfAborted();
  } finally {
    process.off("SIGINT", cancel);
    interrupt.abort();
  }
}
