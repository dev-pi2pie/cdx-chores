import { execFile } from "node:child_process";
import { readFile, readlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";

const ps = promisify(execFile);
export type GhosttyLaunch = { defaults: true } | { config: string };

// Only accept launch forms whose settings we can reproduce. In particular,
// never read the default files for an unidentified or customized instance.
export async function ghosttyLaunch(
  binDir: string,
  platform: NodeJS.Platform,
  signal: AbortSignal,
): Promise<GhosttyLaunch | undefined> {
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
      let args: string[];
      if (platform === "linux") {
        args = (await readFile("/proc/" + pid + "/cmdline", { encoding: "utf8", signal }))
          .split("\0")
          .slice(1, -1);
      } else {
        const command = await fields(pid, "args=");
        if (command === executable) return { defaults: true };
        if (!command.startsWith(executable + " ")) return;
        // ps flattens argv on Darwin. Decline paths with spaces or extra flags.
        args = command.slice(executable.length + 1).split(/\s+/u);
      }
      if (args.length === 0) return { defaults: true };
      if (
        args.length === 2 &&
        args[0] === "--config-default-files=false" &&
        args[1]?.startsWith("--config-file=/")
      )
        return { config: args[1].slice("--config-file=".length) };
      return;
    }
    pid = Number(row[1]);
  }
}
