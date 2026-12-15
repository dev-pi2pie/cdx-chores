import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, readFile, rename, stat, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parsePreference } from "../../../src/cli/configuration/schema";
import { REPO_ROOT, withTempFixtureDir } from "../../helpers/cli-test-utils";

test("the standalone generator writes a stable, closed configuration schema", () =>
  withTempFixtureDir("editor-schema", async (cwd) => {
    const script = "scripts/generate-config-schema.mjs";
    for (const path of [script, "src/configuration-schema.mjs"]) {
      await mkdir(join(cwd, dirname(path)));
      await copyFile(join(REPO_ROOT, path), join(cwd, path));
    }
    const run = () => spawnSync("node", [script], { cwd, encoding: "utf8", timeout: 5000 });
    const target = join(cwd, "dist/schemas/cdx-chores.schema.json");
    const first = run();
    expect(first.status, first.stderr).toBe(0);
    const text = await readFile(target, "utf8");
    expect(text.endsWith("\n")).toBe(true);
    const schema = JSON.parse(text);
    expect(schema.$schema).toBe("http://json-schema.org/draft-04/schema#");
    expect(schema).toMatchObject({ type: "object", additionalProperties: false });
    expect(schema).not.toHaveProperty("required");
    expect(Object.keys(schema.properties).sort()).toEqual([
      "$schema",
      "cli",
      "codex-bench",
      "interactive",
    ]);
    expect(schema.properties.$schema).toMatchObject({ type: "string", pattern: "\\S" });
    const common = [
      "codex-model",
      "codex-provider",
      "codex-reasoning-effort",
      "codex-speed",
      "session-retention",
    ];
    const helpers = [...common, "codex-timeout"];
    for (const [name, keys] of Object.entries({
      cli: [...helpers, "color-theme", "no-color", "path-style"],
      interactive: helpers,
      "codex-bench": [...common, "case", "runs", "compact", "show-token-usage"],
    })) {
      const section = schema.properties[name];
      expect(section).toMatchObject({ type: "object", additionalProperties: false });
      expect(section).not.toHaveProperty("required");
      expect(Object.keys(section.properties).sort()).toEqual(keys.sort());
    }
    const cli = schema.properties.cli.properties;
    expect(cli["no-color"].type).toBe("boolean");
    const styles = cli["path-style"].anyOf;
    expect(styles[0].enum).toEqual(["relative", "absolute"]);
    const style = new RegExp(styles[1].pattern);
    expect(style.test("RELATIVE")).toBe(true);
    expect(style.test("abs")).toBe(false);
    expect(style.test("rel")).toBe(false);
    for (const [key, sample] of Object.entries({
      "color-theme": "Light",
      "path-style": "Absolute",
      "codex-speed": "FAST",
      "codex-reasoning-effort": "xHigh",
      "session-retention": "Archive",
    })) {
      const { type, anyOf } = cli[key];
      expect(type).toBe("string");
      expect(anyOf[0].enum).toContain(sample.toLowerCase());
      const pattern = new RegExp(anyOf[1].pattern);
      expect(pattern.test(sample)).toBe(true);
      expect(pattern.test(sample + " ")).toBe(false);
    }
    for (const [key, sample] of Object.entries({
      "color-theme": "dar\u212A",
      "session-retention": "\u212AEEP",
    })) {
      expect(parsePreference("cli", key, "string", sample)).toEqual({
        value: sample.toLowerCase(),
      });
      expect(new RegExp(cli[key].anyOf[1].pattern).test(sample)).toBe(true);
    }
    const duration = new RegExp(cli["codex-timeout"].pattern);
    for (const value of ["1Ms", "60S", "2M"]) expect(duration.test(value)).toBe(true);
    for (const value of ["0s", "2h", "2"]) expect(duration.test(value)).toBe(false);
    const bench = schema.properties["codex-bench"];
    expect(bench.properties.compact.type).toBe("boolean");
    expect(bench.properties["show-token-usage"].type).toBe("boolean");
    expect(bench.not.anyOf).toEqual([
      { required: ["case", "codex-model"] },
      { required: ["case", "codex-speed"] },
    ]);
    expect(bench.properties.runs).toMatchObject({
      type: "integer",
      minimum: 1,
      maximum: Number.MAX_SAFE_INTEGER,
    });
    expect(cli["codex-model"].type).toBe("string");
    for (const key of ["codex-model", "codex-speed", "case"]) {
      const list = bench.properties[key];
      expect(list).toMatchObject({ type: "array", minItems: 1, items: { type: "string" } });
      expect(list.uniqueItems).not.toBe(true);
    }
    const pair = new RegExp(bench.properties.case.items.pattern);
    expect(pair.test("A=B=Inherit")).toBe(true);
    expect(pair.test(" =Fast")).toBe(false);

    await utimes(target, 1, 1);
    expect(run().status).toBe(0);
    expect((await stat(target)).mtimeMs).toBe(1000);
    await writeFile(target, "outdated");
    expect(run().status).toBe(0);
    expect(await readFile(target, "utf8")).toBe(text);
    // A file in place of the output directory must fail the build.
    await rename(join(cwd, "dist"), join(cwd, "previous"));
    await writeFile(join(cwd, "dist"), "blocked");
    expect(run().status).toBe(1);
  }));
