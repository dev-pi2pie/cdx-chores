import { constants } from "node:fs";
import { lstat, mkdir, open } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

/** Native metadata selects one cache directory, never an arbitrary relative path. */
export function nativeCacheParts(
  version: unknown,
  platform: unknown,
): [string, string, string, string] {
  if (
    typeof version !== "string" ||
    version.match(/^v\d+\.\d+\.\d+$/)?.[0] !== version ||
    typeof platform !== "string" ||
    platform.match(/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/)?.[0] !== platform
  ) {
    throw new Error("Unrecognized native cache layout.");
  }
  return [".duckdb", "extensions", version, platform];
}

export async function copyNativeCache(
  sourceHome: string | undefined,
  destinationHome: string | undefined,
  cacheParts: ReturnType<typeof nativeCacheParts>,
  extensions: readonly ("excel" | "sqlite_scanner")[] = ["excel", "sqlite_scanner"],
): Promise<void> {
  if (!sourceHome || !isAbsolute(sourceHome) || !destinationHome || !isAbsolute(destinationHome))
    throw new Error("Missing isolated cache context.");
  let source = sourceHome;
  // Do not traverse symlinks below the explicitly supplied cache-source home.
  for (const part of cacheParts) {
    source = join(source, part);
    const stat = await lstat(source);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe cache directory.");
  }
  const destination = join(destinationHome, ...cacheParts);
  await mkdir(destination, { recursive: true });
  for (const extension of extensions) {
    for (const suffix of [".duckdb_extension", ".duckdb_extension.info"]) {
      const name = `${extension}${suffix}`;
      const input = await open(join(source, name), constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const stat = await input.stat();
        if (!stat.isFile() || stat.size === 0 || stat.size > 64 * 1024 * 1024)
          throw new Error("Invalid cache file.");
        const output = await open(join(destination, name), "wx", 0o600);
        try {
          await output.writeFile(await input.readFile());
        } finally {
          await output.close();
        }
      } finally {
        await input.close();
      }
    }
  }
}
