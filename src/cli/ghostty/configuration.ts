import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { classifyLuminance, type TerminalTheme } from "../palette";
import type { GhosttyLaunch } from "./launch";

type ConfigFile = { path: string; optional: boolean };
const maxFileBytes = 256 * 1024;

async function readSettings(file: ConfigFile, signal: AbortSignal) {
  signal.throwIfAborted();
  const handle = await open(
    file.path,
    constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY,
  ).catch((error: NodeJS.ErrnoException) => {
    if (file.optional && error.code === "ENOENT") return undefined;
    throw error;
  });
  if (!handle) return;
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maxFileBytes)
      throw new Error("Unsupported configuration file");
    const bytes = Buffer.alloc(stat.size + 1);
    const { bytesRead } = await handle.read(bytes);
    if (bytesRead !== stat.size) throw new Error("Configuration changed during read");
    return bytes.toString("utf8", 0, bytesRead);
  } finally {
    await handle.close();
  }
}

function settings(contents: string) {
  const result: [string, string][] = [];
  for (const line of contents.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const assignment = /^([a-z\d-]+)\s*=\s*(.*)$/u.exec(trimmed);
    if (!assignment || trimmed.endsWith("\\") || trimmed.includes('"""'))
      throw new Error("Unsupported Ghostty syntax");
    const [, key, raw] = assignment;
    if (!["background", "theme", "config-file"].includes(key!)) continue;
    if (key === "config-file" && raw!.startsWith('"?')) throw new Error("Ambiguous include path");
    const value = raw!.startsWith('"') && raw!.endsWith('"') ? raw!.slice(1, -1) : raw!;
    if (value.includes('"') || value.includes("\\")) throw new Error("Unsupported Ghostty value");
    result.push([key!, value]);
  }
  return result;
}

function backgroundTheme(value: string | undefined): TerminalTheme | undefined {
  const hex = /^#?([0-9a-f]{6})$/iu.exec(value ?? "")?.[1];
  if (!hex) return;
  const channel = (offset: number) => {
    const srgb = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return classifyLuminance(0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4));
}

export async function readFixedGhosttyTheme(
  launch: GhosttyLaunch,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  signal: AbortSignal,
): Promise<TerminalTheme | undefined> {
  const home = env.HOME;
  if (!home || !isAbsolute(home)) return;
  const xdg = env.XDG_CONFIG_HOME || join(home, ".config");
  if (!isAbsolute(xdg)) return;
  const directories = [join(xdg, "ghostty")];
  if (platform === "darwin") {
    // Foundation can use a separate home for Application Support on macOS.
    const foundationHome = env.CFFIXED_USER_HOME || home;
    if (!isAbsolute(foundationHome)) return;
    directories.push(join(foundationHome, "Library/Application Support/com.mitchellh.ghostty"));
  }
  const files: ConfigFile[] =
    "config" in launch
      ? [{ path: launch.config, optional: false }]
      : directories.flatMap((dir) =>
          ["config", "config.ghostty"].map((name) => ({ path: join(dir, name), optional: true })),
        );
  let theme: string | undefined;
  let background: string | undefined;
  // Ghostty loads default roots first. A root can then appear once in the include queue.
  const included = new Set<string>("config" in launch ? [launch.config] : []);
  for (const file of files) {
    const contents = await readSettings(file, signal);
    if (contents === undefined) continue;
    for (const [key, value] of settings(contents)) {
      if (key === "theme") theme = value;
      else if (key === "background") background = value;
      else {
        const optional = value.startsWith("?");
        const path = optional ? value.slice(1) : value;
        if (!path || path.includes("$") || (path.startsWith("~") && !path.startsWith("~/"))) return;
        const target = path.startsWith("~/")
          ? join(home, path.slice(2))
          : resolve(dirname(file.path), path);
        if (included.has(target)) continue;
        if (files.length >= 32) return;
        included.add(target);
        files.push({ path: target, optional });
      }
    }
  }
  if (!theme) return backgroundTheme(background);
  if (theme.includes(":") || theme.includes(",") || (!isAbsolute(theme) && theme.includes("/")))
    return;
  const candidates = isAbsolute(theme) ? [theme] : [join(xdg, "ghostty/themes", theme)];
  if (!isAbsolute(theme) && env.GHOSTTY_RESOURCES_DIR && isAbsolute(env.GHOSTTY_RESOURCES_DIR))
    candidates.push(join(env.GHOSTTY_RESOURCES_DIR, "themes", theme));
  for (const path of candidates) {
    const contents = await readSettings({ path, optional: true }, signal);
    if (contents === undefined) continue;
    const themeBackground = settings(contents)
      .filter(([key]) => key === "background")
      .at(-1)?.[1];
    return backgroundTheme(background ?? themeBackground);
  }
}
