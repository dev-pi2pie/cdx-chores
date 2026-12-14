import { join } from "node:path";

// Share the allowlist between installed CLI launchers and standalone SDK probes.
export function liveEnvironment(root: string, path: string | undefined) {
  if (!path) throw new Error("Required fixture PATH is missing.");
  return {
    PATH: path,
    HOME: join(root, "home"),
    USERPROFILE: join(root, "home"),
    TMPDIR: join(root, "tmp"),
    XDG_CONFIG_HOME: join(root, "config"),
    XDG_DATA_HOME: join(root, "data"),
    XDG_CACHE_HOME: join(root, "cache"),
    GIT_CEILING_DIRECTORIES: root,
  };
}
