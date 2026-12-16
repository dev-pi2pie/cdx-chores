import { stat } from "node:fs/promises";
import { userInfo } from "node:os";
import { posix, win32 } from "node:path";
import type { Format } from "../../structured-data";

export type FileSource = "user" | "project" | "explicit";
export type FileRole = "user" | "project" | "explicit-user" | "explicit-project" | "preset";
export type FileMode =
  | { mode: "automatic" | "disabled" }
  | { mode: "explicit"; path: string }
  | { mode: "combined"; path: string };
export type DiscoveryInput = FileMode & {
  cwd: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  systemHome?: () => string | undefined;
  directoryId?: (directory: string) => Promise<string | undefined>;
};

export type Candidate = { filename: string | null; alias: string; format?: Format };
type RootInfo = {
  variable: "HOME" | "USERPROFILE" | "APPDATA" | "XDG_CONFIG_HOME";
  state: "missing" | "invalid" | "available";
  origin?: "environment" | "system" | "conventional";
};
type Directory = { path: string; alias: string };
const formats: Format[] = ["toml", "jsonc", "json"];

async function directoryId(directory: string) {
  try {
    // Let the OS follow directory links before interpreting any parent components.
    const entry = await stat(directory, { bigint: true });
    if (entry.isDirectory()) return `${entry.dev}:${entry.ino}`;
  } catch {
    // A missing or inaccessible directory cannot establish an alias.
  }
  return undefined;
}

export async function explicitRole(
  input: DiscoveryInput,
  candidate: Candidate,
  user: Candidate[],
): Promise<FileRole> {
  const path = (input.platform ?? process.platform) === "win32" ? win32 : posix;
  const { filename, format } = candidate;
  if (
    input.mode !== "combined" ||
    !filename ||
    !format ||
    path.basename(filename) !== `cdx-chores.${format}`
  )
    return "preset";

  // Compare only the parent. The last component may itself be a link to another role.
  const parent = path.dirname(filename);
  const identify = input.directoryId ?? directoryId;
  const id = await identify(parent);
  const matches = async (directory: string) =>
    parent === directory || (id !== undefined && id === (await identify(directory)));
  if (await matches(input.cwd)) return "explicit-project";
  const directories = new Set(
    user.flatMap(({ filename }) => (filename ? [path.dirname(filename)] : [])),
  );
  for (const directory of directories) {
    if (await matches(directory)) return "explicit-user";
  }
  return "preset";
}

// POSIX must traverse each directory (including symlinks) before interpreting "..".
function resolvePosix(directory: string, filename: string) {
  if (posix.isAbsolute(filename)) return filename;
  return directory.endsWith("/") ? directory + filename : directory + "/" + filename;
}

function qualified(value: string, windows: boolean) {
  if (value.includes("\0")) return false;
  if (!windows) return posix.isAbsolute(value);
  // win32.isAbsolute also accepts root-relative paths and incomplete UNC shares.
  return (
    /^[a-z]:[\\/]/i.test(value) ||
    /^[\\/]{2}(?![?.][\\/])[^\\/]+[\\/](?!\.{1,2}(?:[\\/]|$))[^\\/]+/.test(value)
  );
}

export function configurationPaths(input: DiscoveryInput) {
  const platform = input.platform ?? process.platform;
  const automatic = input.mode === "automatic" || input.mode === "combined";
  const windows = platform === "win32";
  const path = windows ? win32 : posix;
  const env = input.env ?? process.env;
  const roots: RootInfo[] = [];
  const cwd = { path: input.cwd, alias: "." };
  const aliases: Directory[] = [];

  // path.relative collapses parent components in both operands and can mislabel the file.
  function addAlias(directory: Directory) {
    if (!windows && directory.path.split("/").includes("..")) return;
    aliases.push({ path: path.normalize(directory.path), alias: directory.alias });
  }
  addAlias(cwd);

  function explicitAlias(filename: string) {
    if (!windows && filename.split("/").includes("..")) return "<external>";
    for (const root of aliases.sort((a, b) => b.path.length - a.path.length)) {
      const part = path.relative(root.path, filename);
      if (part === ".." || part.startsWith(".." + path.sep) || path.isAbsolute(part)) continue;
      return part ? root.alias + path.sep + part : root.alias;
    }
    return "<external>";
  }

  function root(
    variable: RootInfo["variable"],
    alias: string,
    fallback?: () => string | undefined,
  ) {
    const raw = env[variable];
    const info: RootInfo = {
      variable,
      state: !raw ? "missing" : qualified(raw, windows) ? "available" : "invalid",
    };
    roots.push(info);
    let value = raw;
    if (value && info.state === "available") info.origin = "environment";
    else {
      try {
        value = fallback?.();
      } catch {
        return;
      }
      if (!value || !qualified(value, windows)) return;
      info.origin = variable === "APPDATA" ? "conventional" : "system";
    }
    const directory = { path: value, alias };
    addAlias(directory);
    return directory;
  }

  const xdg = root("XDG_CONFIG_HOME", windows ? "%XDG_CONFIG_HOME%" : "$XDG_CONFIG_HOME");
  const home = root(
    windows ? "USERPROFILE" : "HOME",
    windows ? "%USERPROFILE%" : "~",
    !automatic || xdg ? undefined : (input.systemHome ?? (() => userInfo().homedir)),
  );
  const roaming = windows
    ? root("APPDATA", "%APPDATA%", () => home && path.join(home.path, "AppData", "Roaming"))
    : undefined;
  const user: Candidate[] = [],
    project: Candidate[] = [],
    explicit: Candidate[] = [];
  function candidates(target: Candidate[], directory: Directory, ...parts: string[]) {
    for (const format of formats) {
      const suffix = path.join(...parts, "cdx-chores." + format);
      target.push({
        filename: windows
          ? win32.join(directory.path, suffix)
          : resolvePosix(directory.path, suffix),
        alias: directory.alias + path.sep + suffix,
        format,
      });
    }
  }
  function userRoot(directory: Directory, ...parts: string[]) {
    candidates(user, directory, ...parts, "cdx-chores");
    candidates(user, directory, ...parts);
  }
  if (automatic) {
    if (xdg) userRoot(xdg);
    else {
      if (home) userRoot(home, ".config");
      if (roaming) userRoot(roaming);
    }
    candidates(project, cwd);
  }
  if (input.mode === "explicit" || input.mode === "combined") {
    // Resolving C:file from D:\work otherwise consults the process's per-drive cwd.
    const drive = windows && /^[a-z]:(?![\\/])/i.exec(input.path)?.[0];
    if (drive && drive.toLowerCase() !== input.cwd.slice(0, 2).toLowerCase()) {
      explicit.push({ filename: null, alias: "<external>" });
      return { platform, roots, user, project, explicit };
    }
    const filename = windows
      ? win32.resolve(input.cwd, input.path)
      : resolvePosix(input.cwd, input.path);
    const format = formats.find((f) => filename.endsWith("." + f));
    explicit.push({ filename, alias: explicitAlias(filename), format });
  }
  return { platform, roots, user, project, explicit };
}
