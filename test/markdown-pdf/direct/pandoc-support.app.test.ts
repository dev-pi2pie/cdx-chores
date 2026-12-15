import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { withTempFixtureDir } from "../../helpers/cli-test-utils";
import { withPandocFixtureDir } from "../pandoc-support";

test("Pandoc fixtures reuse only successful version probes and isolate conversions", async () => {
  await withTempFixtureDir("pandoc-bin", async (bin) => {
    const previous = process.env.PATH;
    const executable = join(bin, "pandoc");
    const install = async (version: string) => {
      await writeFile(
        executable,
        `#!/bin/sh
set -eu
echo "$*" >> "$PATH/calls"
if [ "$*" = "--version" ]; then
  if [ ! -f "$PATH/attempted" ]; then
    : > "$PATH/attempted"
    exit 42
  fi
  echo "pandoc ${version}"
else
  echo "$PWD $HOME $TMPDIR"
fi
`,
        { mode: 0o755 },
      );
    };
    try {
      process.env.PATH = bin;
      await install("3.9");
      await expect(withPandocFixtureDir("bad-probe", async () => {})).rejects.toThrow(
        '"exitCode":42',
      );

      // Retry the unchanged executable so a cached failure cannot escape detection.
      const dirs = new Set<string>();
      for (const prefix of ["first", "second"]) {
        await withPandocFixtureDir(prefix, async (dir, run) => {
          dirs.add(dir);
          expect((await run(["--version"])).stdout).toBe("pandoc 3.9\n");
          expect((await run(["convert"])).stdout.trim()).toBe(
            `${dir} ${dir}/.pandoc-home ${dir}/.pandoc-tmp`,
          );
        });
      }
      expect(dirs.size).toBe(2);
      await install("2.0-replacement");
      await withPandocFixtureDir("replacement", async (_, run) => {
        expect((await run(["--version"])).stdout).toBe("pandoc 2.0-replacement\n");
        await run(["--version", "extra"]);
      });
      expect((await readFile(join(bin, "calls"), "utf8")).trim().split("\n")).toEqual([
        "--version",
        "--version",
        "convert",
        "convert",
        "--version",
        "--version extra",
      ]);
    } finally {
      if (previous === undefined) delete process.env.PATH;
      else process.env.PATH = previous;
    }
  });
}, 45_000);
