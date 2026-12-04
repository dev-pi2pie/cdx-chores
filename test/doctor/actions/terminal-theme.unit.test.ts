import { expect, test } from "bun:test";

import { formatTerminalThemeReport } from "../../../src/cli/doctor/terminal-theme";
import { createActionTestRuntime } from "../../helpers/cli-action-test-utils";

const cutoff = Math.sqrt(0.0525) - 0.05;

test.each([
  [cutoff - Number.EPSILON, "dark"],
  [cutoff, "light"],
  [((0x75 / 255 + 0.055) / 1.055) ** 2.4, "dark"],
  [((0x76 / 255 + 0.055) / 1.055) ** 2.4, "light"],
] as const)("classifies supplied luminance %s as %s", (luminance, expected) => {
  const { runtime } = createActionTestRuntime({ colorEnabled: false });
  const background = { luminance, source: "Test measurement" };
  const report = JSON.parse(formatTerminalThemeReport(runtime, true, background));
  expect(report).toEqual({
    theme: expected,
    backgroundColor: null,
    source: background.source,
    reason: null,
    palette: { theme: expected, origin: "detected" },
  });
  expect(formatTerminalThemeReport(runtime, false, background)).not.toContain("Background color");
});

test.each([NaN, Infinity, -0.1, 1.1])("ignores invalid relative luminance %s", (luminance) => {
  const { runtime } = createActionTestRuntime({ colorEnabled: false });
  const evidence = { luminance, source: "Invalid reading", backgroundColor: "#ffffff" };
  for (const json of [false, true]) {
    expect(formatTerminalThemeReport(runtime, json, evidence)).toBe(
      formatTerminalThemeReport(runtime, json),
    );
  }
});
