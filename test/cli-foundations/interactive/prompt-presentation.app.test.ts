import { expect, spyOn, test } from "bun:test";
import * as prompts from "@inquirer/prompts";
import { join } from "node:path";
import { runInteractiveMode } from "../../../src/cli/interactive";
import { createCapturedRuntime, withTempFixtureDir } from "../../helpers/cli-test-utils";

test("Interactive conversion honors color suppression across input, selection and confirmation", () =>
  withTempFixtureDir("convert-presentation", async (cwd) => {
    await Bun.write(join(cwd, "rows.csv"), "name\nsample\n");
    const input = spyOn(prompts, "input").mockResolvedValue("rows.csv");
    const select = spyOn(prompts, "select")
      .mockResolvedValueOnce("json")
      .mockResolvedValueOnce("default");
    const confirm = spyOn(prompts, "confirm").mockResolvedValue(false);
    try {
      const { runtime } = createCapturedRuntime({ cwd, colorEnabled: false });
      Object.assign(runtime.stdout, { isTTY: true });
      runtime.stdin = { isTTY: false } as NodeJS.ReadStream;
      await runInteractiveMode(runtime, {
        selectInteractiveActionImpl: async () => "data:convert",
      });
      const calls = [...input.mock.calls, ...select.mock.calls, ...confirm.mock.calls];
      expect(calls.map(([config]) => config.message)).toEqual([
        "Input CSV, TSV, or JSON file",
        "Convert to",
        "Output JSON file destination",
        "Pretty-print JSON?",
        "Overwrite if exists?",
      ]);
      for (const [{ theme }] of calls) {
        const { message, answer } = theme?.style ?? {};
        if (typeof message !== "function" || typeof answer !== "function")
          throw new Error("Missing prompt presentation");
        expect(message("Prompt", "idle")).toBe("Prompt");
        expect(answer("Answer")).toBe("Answer");
      }
      expect(await Bun.file(join(cwd, "rows.json")).json()).toEqual([{ name: "sample" }]);
    } finally {
      input.mockRestore();
      select.mockRestore();
      confirm.mockRestore();
    }
  }));
