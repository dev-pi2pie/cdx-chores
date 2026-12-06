import { execFile } from "node:child_process";
import { readFile, readlink } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";

const ps = promisify(execFile);
export type GhosttyLaunch = { defaults: true } | { config: string };

export function launchOptions(args: string[]): GhosttyLaunch | undefined {
  if (args.length === 0) return { defaults: true };
  if (
    args.length === 2 &&
    args[0] === "--config-default-files=false" &&
    args[1]?.startsWith("--config-file=/")
  )
    return { config: args[1].slice("--config-file=".length) };
}

const directoryKeys = new Set([
  "HOME",
  "CFFIXED_USER_HOME",
  "XDG_CONFIG_HOME",
  "GHOSTTY_RESOURCES_DIR",
]);

// Retain only the configuration directories of the identified terminal owner.
// Linux preserves entry boundaries. Darwin ps separates entries with spaces.
export function launchDirectories(
  entries: string[],
  bundledResources: string,
): NodeJS.ProcessEnv | undefined {
  const paths: NodeJS.ProcessEnv = {};
  for (const entry of entries) {
    const equals = entry.indexOf("=");
    const key = entry.slice(0, equals);
    if (!directoryKeys.has(key)) continue;
    const value = entry.slice(equals + 1);
    if (Object.hasOwn(paths, key) || (value && !isAbsolute(value)) || /\p{Cc}/u.test(value)) return;
    paths[key] = value;
  }
  if (!paths.HOME) return;
  paths.GHOSTTY_RESOURCES_DIR ||= bundledResources;
  return paths;
}

// Only accept launch forms whose settings we can reproduce. In particular,
// never read the default files for an unidentified or customized instance.
export async function ghosttyLaunch(
  binDir: string,
  platform: NodeJS.Platform,
  signal: AbortSignal,
) {
  if (!isAbsolute(binDir) || (platform !== "darwin" && platform !== "linux")) return;
  const executable = join(binDir, "ghostty");
  const fields = async (pid: number, format: string) =>
    (
      await ps("/bin/ps", ["-ww", "-p", String(pid), "-o", format], { signal, maxBuffer: 16384 })
    ).stdout.trim();
  for (let pid = process.ppid, depth = 0; pid > 1 && depth < 16; depth++) {
    const row = /^(\d+)\s+(.+)$/u.exec(await fields(pid, "ppid=,comm="));
    if (!row) return;
    const matches =
      platform === "darwin"
        ? row[2] === executable
        : row[2] === "ghostty" && (await readlink("/proc/" + pid + "/exe")) === executable;
    if (matches) {
      if (platform === "linux") {
        const args = (await readFile("/proc/" + pid + "/cmdline", { encoding: "utf8", signal }))
          .split("\0")
          .slice(1, -1);
        const launch = launchOptions(args);
        if (!launch) return;
        const entries = (
          await readFile("/proc/" + pid + "/environ", { encoding: "utf8", signal })
        ).split("\0");
        const directories = launchDirectories(entries, resolve(binDir, "../share/ghostty"));
        return directories && { launch, directories };
      }
      const command = await fields(pid, "args=");
      if (command !== executable && !command.startsWith(executable + " ")) return;
      const launch = launchOptions(
        command === executable ? [] : command.slice(executable.length + 1).split(/\s+/u),
      );
      if (!launch) return;
      const { stdout } = await ps("/bin/ps", ["-Eww", "-p", String(pid), "-o", "args="], {
        signal,
        maxBuffer: 256 * 1024,
      });
      const line = stdout.trim();
      if (!line.startsWith(command + " ")) return;
      const entries = line.slice(command.length + 1).split(/ +(?=[a-zA-Z_][\w]*=)/u);
      const directories = launchDirectories(entries, resolve(binDir, "../Resources/ghostty"));
      return directories && { launch, directories };
    }
    pid = Number(row[1]);
  }
}
