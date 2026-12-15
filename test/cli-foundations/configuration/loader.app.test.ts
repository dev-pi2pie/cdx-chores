import { expect, spyOn, test } from "bun:test";
import { link, mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadConfiguration } from "../../../src/cli/configuration/loader";
import { discover } from "../../../src/cli/configuration/discovery";
import { resolveConfiguration } from "../../../src/cli/configuration/resolution";
import * as validation from "../../../src/cli/configuration/validation";
import * as structured from "../../../src/structured-data";
import { startFixtureProcess } from "../../../scripts/testing/fixtures/fixture-process";
import { withTempFixtureDir } from "../../helpers/cli-test-utils";

async function fixture(cwd: string) {
  const user = join(cwd, "user");
  await mkdir(user);
  return { cwd, env: { XDG_CONFIG_HOME: user, HOME: cwd }, mode: "automatic" } as const;
}

test("a failed winner never falls back or suppresses inspection of the other file", () =>
  withTempFixtureDir("config", async (cwd) => {
    const input = await fixture(cwd);
    await writeFile(join(input.env.XDG_CONFIG_HOME, "cdx-chores.jsonc"), '{"interactive":{},}');
    await writeFile(join(cwd, "cdx-chores.json"), "{}");
    await writeFile(join(cwd, "cdx-chores.toml"), "x=1\nx=2");
    const load = await loadConfiguration(input, { inspectShadowed: true });
    expect(load.discovery.sources[1]?.shadowed[0]?.format).toBe("json");
    expect(load.files).toMatchObject([
      { source: "user", result: { ok: true } },
      { source: "project", result: { ok: false, diagnostic: { code: "duplicate" } } },
    ]);
    const blocked = await loadConfiguration(input, {
      probe: async (f) => (f.startsWith(input.env.XDG_CONFIG_HOME) ? "inaccessible" : "present"),
    });
    expect(blocked.files).toContainEqual({
      source: "user",
      alias: "$XDG_CONFIG_HOME/cdx-chores/cdx-chores.toml",
      failure: { code: "inspection" },
    });
    expect(blocked.files).toHaveLength(2);
  }));

test("same-file selections are processed once using open file identities", () =>
  withTempFixtureDir("config", async (cwd) => {
    const input = await fixture(cwd);
    const project = join(cwd, "cdx-chores.json");
    await writeFile(project, "{}");
    const identical = await loadConfiguration({ ...input, env: { XDG_CONFIG_HOME: cwd } });
    expect(identical.files).toMatchObject([{ source: "project", result: { ok: true } }]);
    await link(project, join(input.env.XDG_CONFIG_HOME, "cdx-chores.json"));
    const hard = await loadConfiguration(input);
    expect(hard.files).toHaveLength(1);
    expect(hard.discovery.sources.map((s) => s.state)).toEqual(["shared", "selected"]);
    if (process.platform === "win32") return;
    const linked = join(cwd, "linked");
    await mkdir(linked);
    await symlink(project, join(linked, "cdx-chores.json"));
    const same = await loadConfiguration({ ...input, env: { XDG_CONFIG_HOME: linked } });
    expect(same.files).toHaveLength(1);
    expect(same.files[0]?.source).toBe("project");
    await symlink(project, join(input.env.XDG_CONFIG_HOME, "cdx-chores.toml"));
    const conflict = await loadConfiguration(input);
    expect(conflict.files).toMatchObject([
      { source: "project", failure: { code: "format-conflict", other: { format: "toml" } } },
    ]);
    expect(conflict.files).toHaveLength(1);
    expect(JSON.stringify(conflict)).not.toContain(cwd);
  }));

test.skipIf(process.platform === "win32")(
  "POSIX configuration paths traverse directories before resolving parent components",
  () =>
    withTempFixtureDir("config", async (cwd) => {
      const input = await fixture(cwd);
      const target = join(input.env.XDG_CONFIG_HOME, "settings");
      await mkdir(target);
      await symlink(target, join(cwd, "link"));
      const name = "cdx-chores.toml";
      const contents = '[cli]\ncolor-theme = "light"';
      await writeFile(join(input.env.XDG_CONFIG_HOME, name), contents);
      await writeFile(join(cwd, name), '[cli]\ncolor-theme = "dark"');

      const explicit = async (path: string) =>
        (await loadConfiguration({ ...input, mode: "explicit", path })).files;
      for (const path of [`link/../${name}`, `${cwd}/link/../${name}`]) {
        expect(await explicit(path)).toMatchObject([
          { source: "explicit", alias: "<external>", text: contents },
        ]);
      }
      for (const entry of ["missing", name]) {
        expect(await explicit(`${entry}/../${name}`)).toMatchObject([
          { source: "explicit", failure: { code: "unavailable" } },
        ]);
      }
      const env = { XDG_CONFIG_HOME: `${cwd}/link/..` };
      expect((await loadConfiguration({ ...input, env })).files[0]).toMatchObject({
        source: "user",
        text: contents,
      });
    }),
);

test("explicit files enforce byte limits including BOM before decoding", () =>
  withTempFixtureDir("config", async (cwd) => {
    const input = { ...(await fixture(cwd)), mode: "explicit", path: "alternative.json" } as const;
    async function read(bytes: Uint8Array) {
      await writeFile(join(cwd, input.path), bytes);
      return (await loadConfiguration(input, { byteLimit: 5 })).files[0];
    }
    expect(await read(Buffer.from("\ufeff{}"))).toMatchObject({ text: "{}", result: { ok: true } });
    expect(await read(Buffer.from([0xff, 1, 2, 3, 4, 5]))).toMatchObject({
      failure: { code: "bytes", maximum: 5 },
    });
    expect(await read(Buffer.from([0xff]))).toMatchObject({ failure: { code: "invalid-utf8" } });
    for (const [path, code] of [
      ["missing.toml", "unavailable"],
      ["file.ini", "unsupported-format"],
    ] as const) {
      expect((await loadConfiguration({ ...input, path })).files[0]).toMatchObject({
        failure: { code },
      });
    }
  }));

test(
  "selected directories and dangling links block a lower-ranked file",
  () =>
    withTempFixtureDir("config", async (cwd) => {
      const input = await fixture(cwd);
      await writeFile(join(cwd, "cdx-chores.json"), "{}");
      await mkdir(join(cwd, "cdx-chores.jsonc"));
      expect((await loadConfiguration(input)).files[0]).toMatchObject({
        failure: { code: "not-regular" },
      });
      if (process.platform !== "win32") {
        await symlink("absent", join(cwd, "cdx-chores.toml"));
        expect((await loadConfiguration(input)).files[0]).toMatchObject({
          failure: { code: "unavailable" },
        });
      }
    }),
  5000,
);

test.skipIf(process.platform === "win32" || !Bun.which("mkfifo"))(
  "Node rejects a named pipe without a writer before reading",
  async () => {
    let stopped = true;
    await withTempFixtureDir(
      "config-pipe",
      async (cwd) => {
        const file = join(cwd, "cdx-chores.toml");
        expect(Bun.spawnSync(["mkfifo", file], { timeout: 2000 }).exitCode).toBe(0);
        await writeFile(join(cwd, "cdx-chores.json"), "{}");
        const bundle = join(cwd, "loader.mjs");
        const build = await Bun.build({
          entrypoints: [join(import.meta.dir, "../../../src/cli/configuration/loader.ts")],
          target: "node",
        });
        expect(build.success).toBe(true);
        await Bun.write(bundle, build.outputs[0]!);
        const child = startFixtureProcess({
          executable: "node",
          args: [
            "--input-type=module",
            "-e",
            'import {loadConfiguration} from "./loader.mjs"; const r=await loadConfiguration({mode:"automatic",cwd:process.cwd(),env:{XDG_CONFIG_HOME:process.cwd()+"/missing"}});console.log(r.files[0].failure.code);',
          ],
          cwd,
          env: { PATH: process.env.PATH },
          timeoutMs: 3000,
          graceMs: 500,
          cleanupMs: 3000,
          maxOutputBytes: 2048,
        });
        stopped = false;
        const result = await child.completion;
        stopped = result.stopped;
        expect(result.ok, result.stderr).toBe(true);
        expect(result.stdout.trim()).toBe("not-regular");
      },
      () => stopped,
    );
  },
  10000,
);

test.skipIf(process.platform === "win32")(
  "reserved roles follow directory aliases and keep the requested final filename",
  () =>
    withTempFixtureDir("config-roles", async (cwd) => {
      const input = await fixture(cwd);
      const user = input.env.XDG_CONFIG_HOME;
      const name = "cdx-chores.toml";
      await mkdir(join(user, "child"));
      await symlink(join(user, "child"), join(cwd, "alias"));
      await symlink(cwd, join(user, "project"));
      await writeFile(join(user, name), "[cli]");
      await symlink(join(user, name), join(cwd, name));
      await symlink(name, join(cwd, "custom.toml"));
      await link(join(user, name), join(user, "custom.toml"));
      const role = async (path: string, root = user) => {
        const { evidence } = await discover({
          ...input,
          mode: "combined",
          path,
          env: { XDG_CONFIG_HOME: root },
        });
        expect(JSON.stringify(evidence)).not.toContain(cwd);
        return evidence.sources[2]?.role;
      };
      expect(await role(name)).toBe("explicit-project");
      expect(await role(join(user, "project", name))).toBe("explicit-project");
      expect(await role("alias/../" + name)).toBe("explicit-user");
      expect(await role(join(user, name), cwd + "/alias/..")).toBe("explicit-user");
      expect(await role(join(user, "project", name), join(user, "project"))).toBe(
        "explicit-project",
      );
      expect(await role("custom.toml")).toBe("preset");
      expect(await role(join(user, "custom.toml"))).toBe("preset");
    }),
);

test("combined selections use file identity and link directly to the highest-priority source", async () => {
  for (const [userProjectShared, namedTarget, references] of [
    [false, "distinct", [undefined, undefined, undefined]],
    [true, "distinct", ["project", undefined, undefined]],
    [false, "user", ["explicit", undefined, undefined]],
    [false, "project", [undefined, "explicit", undefined]],
    [true, "project", ["explicit", "explicit", undefined]],
  ] as const) {
    await withTempFixtureDir("config-identity", async (cwd) => {
      const input = await fixture(cwd);
      const user = join(input.env.XDG_CONFIG_HOME, "cdx-chores.json");
      const project = join(cwd, "cdx-chores.json");
      const named = join(cwd, "custom.json");
      const text = '{"cli":{"color-theme":"dark"}}';
      await writeFile(user, text);
      if (userProjectShared) await link(user, project);
      else await writeFile(project, text);
      if (namedTarget === "distinct") await writeFile(named, text);
      else await link(namedTarget === "user" ? user : project, named);
      const parse = spyOn(structured, "parseStructuredData");
      const validate = spyOn(validation, "validateFile");
      try {
        const load = await loadConfiguration({ ...input, mode: "combined", path: named });
        const count = references.filter((r) => r === undefined).length;
        expect(load.files).toHaveLength(count);
        expect(load.discovery.sources.map((s) => s.sharedWith)).toEqual([...references]);
        expect(load.discovery.sources.map((s) => s.state)).toEqual(
          references.map((r) => (r ? "shared" : "selected")),
        );
        expect(load.discovery.sources.map((s) => s.role)).toEqual(["user", "project", "preset"]);
        const snapshot = resolveConfiguration(load);
        expect(snapshot.sections.cli.effective?.["color-theme"]).toEqual({
          source: "explicit",
          sourceSection: "cli",
          value: "dark",
        });
        expect(parse).toHaveBeenCalledTimes(count);
        expect(validate).toHaveBeenCalledTimes(count);
      } finally {
        parse.mockRestore();
        validate.mockRestore();
      }
    });
  }
});

test("three selections of one reserved path keep their roles without promoting a shadowed file", () =>
  withTempFixtureDir("config-shared", async (cwd) => {
    const env = { XDG_CONFIG_HOME: cwd };
    const path = "cdx-chores.toml";
    await writeFile(join(cwd, path), '[cli]\ncodex-speed="unsupported"');
    await writeFile(join(cwd, "cdx-chores.json"), "{broken");
    const load = await loadConfiguration(
      { mode: "combined", path, cwd, env },
      { inspectShadowed: true },
    );
    expect(load.files).toHaveLength(1);
    expect(load.discovery.sources).toMatchObject([
      { role: "user", state: "shared", sharedWith: "explicit", shadowed: [{ format: "json" }] },
      { role: "project", state: "shared", sharedWith: "explicit", shadowed: [{ format: "json" }] },
      { role: "explicit-project", state: "selected" },
    ]);
    const { issues } = resolveConfiguration(load);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ source: "explicit", code: "invalid" });
  }));

test("a format conflict skips parsing the shared file without hiding independent selections", () =>
  withTempFixtureDir("config-conflict", async (cwd) => {
    const input = await fixture(cwd);
    const user = join(input.env.XDG_CONFIG_HOME, "cdx-chores.json");
    await writeFile(user, "not parsed");
    await link(user, join(cwd, "alias.toml"));
    await writeFile(join(cwd, "cdx-chores.jsonc"), '{"cli":{"color-theme":"light"}}');
    const parse = spyOn(structured, "parseStructuredData");
    try {
      const load = await loadConfiguration({ ...input, mode: "combined", path: "alias.toml" });
      expect(parse).toHaveBeenCalledTimes(1);
      expect(load.files).toContainEqual(
        expect.objectContaining({
          source: "project",
          result: expect.objectContaining({ ok: true }),
        }),
      );
      expect(load.discovery.sources[0]).toMatchObject({ state: "shared", sharedWith: "explicit" });
      expect(resolveConfiguration(load).issues).toMatchObject([
        { code: "format-conflict", scope: "file", source: "explicit" },
      ]);
    } finally {
      parse.mockRestore();
    }
    const failed = await loadConfiguration({ ...input, mode: "combined", path: "missing.toml" });
    expect(failed.discovery.mode).toBe("combined");
    expect(failed.files).toHaveLength(3);
    expect(failed.files).toContainEqual({
      source: "explicit",
      alias: "./missing.toml",
      failure: { code: "unavailable" },
    });
  }));
