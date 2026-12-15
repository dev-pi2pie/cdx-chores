import { expect, test } from "bun:test";
import { configurationPaths, type DiscoveryInput } from "../../../src/cli/configuration/paths";
import { discover } from "../../../src/cli/configuration/discovery";
import { loadConfiguration } from "../../../src/cli/configuration/loader";

const unix = {
  mode: "automatic",
  cwd: "/work",
  platform: "linux",
  env: { HOME: "/private/home" },
} as const;
const windows = {
  mode: "automatic",
  cwd: "D:/work",
  platform: "win32",
  env: { USERPROFILE: "C:/Users/name", APPDATA: "D:/Roaming" },
} as const;

test("candidate paths follow the Node platform, including under WSL", () => {
  for (const platform of ["darwin", "linux"] as const) {
    const paths = configurationPaths({
      ...unix,
      platform,
      env: { ...unix.env, WSL_DISTRO_NAME: "Ubuntu", APPDATA: "D:/Roaming" },
    });
    expect(paths.user[0]).toMatchObject({
      filename: "/private/home/.config/cdx-chores/cdx-chores.toml",
      alias: "~/.config/cdx-chores/cdx-chores.toml",
    });
    expect(paths.user[3]?.alias).toBe("~/.config/cdx-chores.toml");
    expect(paths.project[0]?.alias).toBe("./cdx-chores.toml");
    expect(paths.roots.map((r) => r.variable)).toEqual(["XDG_CONFIG_HOME", "HOME"]);
  }
  const paths = configurationPaths({
    ...windows,
    env: { ...windows.env, WSL_DISTRO_NAME: "Ubuntu", HOME: "/unused" },
  });
  expect(paths.user.filter((c) => c.format === "toml").map((c) => c.alias)).toEqual([
    "%USERPROFILE%\\.config\\cdx-chores\\cdx-chores.toml",
    "%USERPROFILE%\\.config\\cdx-chores.toml",
    "%APPDATA%\\cdx-chores\\cdx-chores.toml",
    "%APPDATA%\\cdx-chores.toml",
  ]);
  expect(paths.user[0]?.filename).toBe("C:\\Users\\name\\.config\\cdx-chores\\cdx-chores.toml");
  expect(paths.project[0]?.alias).toBe(".\\cdx-chores.toml");
  expect(paths.roots.map((r) => r.variable)).toEqual(["XDG_CONFIG_HOME", "USERPROFILE", "APPDATA"]);
});

test("XDG fully replaces user roots only for qualified paths", () => {
  const user = (root: string) =>
    configurationPaths({ ...windows, env: { ...windows.env, XDG_CONFIG_HOME: root } }).user;
  for (const root of ["C:/Settings", "//server/share"]) {
    expect(user(root)).toHaveLength(6);
    expect(user(root)[0]?.alias).toBe("%XDG_CONFIG_HOME%\\cdx-chores\\cdx-chores.toml");
  }
  for (const root of ["", "relative", "C:config", "\\Config", "\\\\server"]) {
    expect(user(root)).toEqual(configurationPaths(windows).user);
  }
  const paths = configurationPaths({ ...unix, env: { ...unix.env, XDG_CONFIG_HOME: "/custom" } });
  expect(paths.user.every((c) => c.filename?.startsWith("/custom/"))).toBe(true);
  expect(paths.project).toEqual(configurationPaths(unix).project);
});

test("fallback roots record their origin and never resolve missing homes from cwd", () => {
  const paths = configurationPaths({
    ...windows,
    env: { USERPROFILE: "relative" },
    systemHome: () => "C:/account",
  });
  expect(paths.roots.slice(1).map((r) => r.origin)).toEqual(["system", "conventional"]);
  expect(paths.user[6]?.filename).toStartWith("C:\\account\\AppData\\Roaming\\");
  const systemHome = () => {
    throw Error("unavailable");
  };
  expect(
    configurationPaths({ ...windows, env: { APPDATA: "D:/app" }, systemHome }).user[0]?.filename,
  ).toStartWith("D:\\app\\");
  const noHome = configurationPaths({ ...unix, env: { HOME: "" }, systemHome });
  expect(noHome.user).toEqual([]);
  expect(noHome.project).toHaveLength(3);
});

test("directory rank precedes extension and errors below a winner are irrelevant", async () => {
  const { evidence } = await discover(
    unix,
    async (file) => {
      if (file.includes("cdx-chores/")) return file.endsWith(".json") ? "present" : "missing";
      if (file.startsWith("/work/")) return file.endsWith(".toml") ? "missing" : "present";
      return file.endsWith(".toml") ? "present" : "inaccessible";
    },
    true,
  );
  expect(evidence.sources.map((s) => s.selected?.format)).toEqual(["json", "jsonc"]);
  expect(evidence.sources[0]?.shadowed).toEqual([
    { format: "toml", alias: "~/.config/cdx-chores.toml" },
  ]);
  expect(JSON.stringify(evidence)).not.toContain("/private/home");
});

test("a higher priority inspection error stops only that search", async () => {
  const calls: string[] = [];
  const { evidence } = await discover(unix, async (file) => {
    calls.push(file);
    return file.startsWith("/work/") ? "present" : "inaccessible";
  });
  expect(calls).toHaveLength(2);
  expect(evidence.sources.map((s) => s.state)).toEqual(["inaccessible", "selected"]);
});

test("combined discovery keeps independent winners even when a shadowed file is named", async () => {
  const input = {
    ...unix,
    mode: "combined",
    path: "cdx-chores.json",
    directoryId: async (dir: string) => dir,
  } as const;
  const { evidence } = await discover(input, async () => "present", true);
  expect(evidence.mode).toBe("combined");
  expect(evidence.sources.map((s) => s.selected?.alias)).toEqual([
    "~/.config/cdx-chores/cdx-chores.toml",
    "./cdx-chores.toml",
    "./cdx-chores.json",
  ]);
  expect(evidence.sources[1]!.shadowed).toContainEqual(evidence.sources[2]!.selected!);
  for (const state of ["missing", "inaccessible"] as const) {
    const result = await discover(input, async () => state);
    expect(result.evidence.mode).toBe("combined");
    expect(result.evidence.sources.map((s) => s.state)).toEqual([state, state, "selected"]);
  }
});

test("disabled and explicit modes skip automatic probes and mask explicit paths", async () => {
  const check = async (input: DiscoveryInput) =>
    (
      await discover(
        input,
        async () => {
          throw Error("unexpected automatic probe");
        },
        true,
      )
    ).evidence.sources;
  expect((await check({ ...unix, mode: "disabled" })).map((s) => s.state)).toEqual([
    "skipped",
    "skipped",
  ]);
  for (const [path, alias] of [
    ["alternative.json", "./alternative.json"],
    ["/private/home/f.toml", "~/f.toml"],
    ["../work-other/f.toml", "<external>"],
  ] as const) {
    const sources = await check({ ...unix, mode: "explicit", path });
    expect(sources.map((s) => s.state)).toEqual(["skipped", "skipped", "selected"]);
    expect(sources[2]?.selected?.alias).toBe(alias);
  }
  const sources = await check({
    ...unix,
    env: { ...unix.env, XDG_CONFIG_HOME: "/work/link/.." },
    mode: "explicit",
    path: "./here.toml",
  });
  expect(sources[2]?.selected?.alias).toBe("./here.toml");
  expect(
    (await check({ ...windows, mode: "explicit", path: "C:/Other/key.json" }))[2]?.selected?.alias,
  ).toBe("<external>");
  const input = { ...windows, mode: "explicit", path: "C:other.json" } as const;
  expect((await loadConfiguration(input)).files).toEqual([
    { source: "explicit", alias: "<external>", failure: { code: "drive-relative" } },
  ]);
  expect(configurationPaths({ ...input, path: "d:here.json" }).explicit[0]?.alias).toBe(
    ".\\here.json",
  );
});

test("classification uses every effective User directory even after an earlier winner", async () => {
  const classify = async (input: DiscoveryInput, path: string) => {
    const { evidence } = await discover(
      {
        ...input,
        mode: "combined",
        path,
        directoryId: async (dir) =>
          input.platform === "win32" ? dir.replaceAll("/", "\\").toLowerCase() : dir,
      },
      async () => "present",
    );
    return evidence.sources.map((s) => s.role);
  };
  const xdg = { ...unix, env: { ...unix.env, XDG_CONFIG_HOME: "/special" } };
  for (const [input, path, role] of [
    [unix, "/private/home/.config/cdx-chores.jsonc", "explicit-user"],
    [xdg, "/private/home/.config/cdx-chores.json", "preset"],
    [xdg, "/special/cdx-chores.jsonc", "explicit-user"],
    [xdg, "/special/cdx-chores/cdx-chores.toml", "explicit-user"],
    [xdg, "/special/CDX-CHORES.toml", "preset"],
    [xdg, "/work/nested/cdx-chores.toml", "preset"],
    [{ ...xdg, cwd: "/special" }, "/special/cdx-chores.json", "explicit-project"],
    [
      { ...unix, env: { XDG_CONFIG_HOME: "relative" }, systemHome: () => "/account" },
      "/account/.config/cdx-chores.json",
      "explicit-user",
    ],
    [windows, "C:/Users/name/.config/cdx-chores.toml", "explicit-user"],
    [windows, "D:/Roaming/cdx-chores.json", "explicit-user"],
    [windows, "d:/WORK/cdx-chores.toml", "explicit-project"],
    [
      { ...windows, env: { USERPROFILE: "C:/account", XDG_CONFIG_HOME: "C:relative" } },
      "C:/account/AppData/Roaming/cdx-chores.jsonc",
      "explicit-user",
    ],
    [
      { ...windows, env: { ...windows.env, XDG_CONFIG_HOME: "//server/share" } },
      "//server/share/cdx-chores/cdx-chores.toml",
      "explicit-user",
    ],
    [
      { ...windows, env: { ...windows.env, XDG_CONFIG_HOME: "C:/settings" } },
      "D:/Roaming/cdx-chores.toml",
      "preset",
    ],
  ] as const) {
    expect(await classify(input, path)).toEqual(["user", "project", role]);
  }
});

test("skipped scopes do not inspect roots or classify directory aliases", async () => {
  const unexpected = (): never => {
    throw Error("unexpected probe");
  };
  let homeCalls = 0;
  for (const mode of ["disabled", "explicit"] as const) {
    const { evidence } = await discover(
      {
        ...unix,
        mode,
        path: "cdx-chores.toml",
        env: {},
        systemHome: () => {
          homeCalls++;
          return "/account";
        },
        directoryId: unexpected,
      },
      unexpected,
    );
    expect(evidence.sources.slice(0, 2).map((s) => [s.state, s.role])).toEqual([
      ["skipped", undefined],
      ["skipped", undefined],
    ]);
    if (mode === "explicit") expect(evidence.sources[2]?.role).toBe("preset");
  }
  expect(homeCalls).toBe(0);
  const { evidence } = await discover(
    { ...unix, mode: "combined", path: "prefs.toml", directoryId: unexpected },
    async () => "missing",
  );
  expect(evidence.sources.map((s) => s.role)).toEqual([undefined, undefined, "preset"]);
});
