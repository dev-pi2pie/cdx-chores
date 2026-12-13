import { expect, test } from "bun:test";
import { stripVTControlCharacters } from "node:util";

import { writeSessionRetention } from "../../../src/cli/session-retention";
import { createCapturedRuntime } from "../../helpers/cli-test-utils";

test.each(["light", "dark", "plain"] as const)(
  "retention uses the destination width before styling (%s)",
  (theme) => {
    const full = "Codex session retention: delete (explicit file)";
    for (const [columns, expected] of [
      [undefined, full],
      [full.length, full],
      [full.length - 1, "Retention: delete (explicit file)"],
      [17, "Retention: delete\n(explicit file)"],
      [8, "Retentio\nn:\ndelete\n(explici\nt file)"],
    ] as const) {
      const { runtime, stdout, stderr } = createCapturedRuntime({
        colorEnabled: theme !== "plain",
      });
      if (theme !== "plain") runtime.colorTheme = theme;
      Object.assign(stdout, { isTTY: true, columns: 120 });
      Object.assign(stderr, { isTTY: true, columns });
      writeSessionRetention(runtime, runtime.stderr, "delete", "explicit");
      expect(stdout.text).toBe("");
      expect(stripVTControlCharacters(stderr.text)).toBe(expected + "\n");
      if (theme === "plain") expect(stderr.text).toBe(expected + "\n");
      else {
        expect(stderr.text).toContain(theme === "light" ? "\x1b[30mdelete" : "\x1b[33mdelete");
        expect(stderr.text).toContain("\x1b[1m");
        expect(stderr.text).toContain("\x1b[2m(");
      }
    }
  },
);

test("retention emphasizes each mode but keeps redirected text plain", () => {
  const { runtime, stdout, stderr } = createCapturedRuntime();
  runtime.colorTheme = "dark";
  Object.assign(stdout, { isTTY: true });
  Object.assign(stderr, { isTTY: false, columns: 1 });
  writeSessionRetention(runtime, runtime.stdout, "keep", "user");
  writeSessionRetention(runtime, runtime.stdout, "archive", "project");
  writeSessionRetention(runtime, runtime.stderr, "delete", "cli");
  expect(stdout.text).toContain("Codex session retention: \x1b[36mkeep");
  expect(stdout.text).toContain("Codex session retention: \x1b[1m\x1b[36marchive");
  expect(stripVTControlCharacters(stdout.text)).toBe(
    "Codex session retention: keep (user)\nCodex session retention: archive (project)\n",
  );
  expect(stderr.text).toBe("Codex session retention: delete (CLI)\n");
});
