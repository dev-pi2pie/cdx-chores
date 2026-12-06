import { readFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { getCliColors, getCliPalette } from "../colors";
import type { CliRuntime } from "../types";
import { EMBEDDED_PACKAGE_VERSION } from "./version-embedded";

function* candidateSearchRoots(): Generator<string> {
  yield dirname(fileURLToPath(import.meta.url));

  const argvPath = process.argv[1];
  if (typeof argvPath === "string" && argvPath.length > 0) {
    yield dirname(resolvePath(argvPath));
  }

  yield process.cwd();
}

function* walkUpDirectories(start: string, maxLevels: number): Generator<string> {
  let current = start;
  for (let depth = 0; depth < maxLevels; depth += 1) {
    yield current;
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
}

function resolveVersionFromPath(start: string, maxLevels: number): string | null {
  for (const directory of walkUpDirectories(start, maxLevels)) {
    try {
      const raw = readFileSync(join(directory, "package.json"), "utf8");
      const data = JSON.parse(raw) as { version?: string };
      if (data.version) {
        return data.version;
      }
    } catch {
      // Try parent directories.
    }
  }
  return null;
}

function normalizeVersion(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed;
}

type ResolvePackageVersionOptions = {
  embeddedVersion?: string | null;
  candidateRoots?: string[];
  maxLevels?: number;
  resolveFromPath?: (start: string, maxLevels: number) => string | null;
};

export function resolvePackageVersion(options: ResolvePackageVersionOptions = {}): string {
  const embeddedVersion = normalizeVersion(options.embeddedVersion ?? EMBEDDED_PACKAGE_VERSION);
  if (embeddedVersion) {
    return embeddedVersion;
  }

  const maxLevels = options.maxLevels ?? 8;
  const resolveFromPath = options.resolveFromPath ?? resolveVersionFromPath;
  const roots = options.candidateRoots ?? [...candidateSearchRoots()];
  const seen = new Set<string>();
  for (const root of roots) {
    if (seen.has(root)) {
      continue;
    }
    seen.add(root);
    const version = normalizeVersion(resolveFromPath(root, maxLevels));
    if (version) {
      return version;
    }
  }

  return "0.0.0";
}

export function getFormattedVersionLabel(runtime: CliRuntime): string {
  const version = resolvePackageVersion();
  const pc = getCliColors(runtime, runtime.stdout);

  const versionText = `ver.${version}`;
  if (getCliPalette(runtime).theme === "light") {
    const name = pc.bold("cdx-chores");
    const styledVersion = pc.bold(pc.italic(versionText));
    const text = ` ${name} ${styledVersion} `;
    if (!pc.isColorSupported) return text;

    const stream = runtime.stdout as NodeJS.WritableStream & {
      getColorDepth?: () => number;
    };
    const depth = stream.getColorDepth?.() ?? 4;
    if (depth < 8) return pc.inverse(text);

    // Fixed colors keep the light badge and its blue version legible across profile palettes.
    const [background, foreground, blue] =
      depth >= 24
        ? ["48;2;244;248;252", "38;2;32;37;45", "38;2;0;90;156"]
        : ["48;5;255", "38;5;234", "38;5;25"];
    return `\u001b[${background}m\u001b[${foreground}m ${name} \u001b[${blue}m${styledVersion} \u001b[39;49m`;
  }
  return pc.bgBlack(
    pc.bold(pc.italic(` ${pc.whiteBright("cdx-chores")} ${pc.cyanBright(versionText)} `)),
  );
}
