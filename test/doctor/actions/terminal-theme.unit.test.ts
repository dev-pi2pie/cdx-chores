import { expect, test } from "bun:test";

import { formatTerminalThemeReport } from "../../../src/cli/doctor/terminal-theme";
import { createCapturedRuntime } from "../../helpers/cli-test-utils";

const { runtime } = createCapturedRuntime({ colorEnabled: false });

test.each([
  ["light", "Light"],
  ["dark", "Dark"],
] as const)("formats a supplied %s scheme in text and JSON", (theme, label) => {
  const reading = { theme, source: "Sample scheme" };
  const rows = formatTerminalThemeReport(runtime, false, reading).split("\n");
  expect(rows.map((row) => row.replace(/ +/g, " "))).toEqual([
    `Terminal theme ${label} (Sample scheme)`,
    `Palette ${label} (auto)`,
  ]);
  expect(JSON.parse(formatTerminalThemeReport(runtime, true, reading))).toEqual({
    theme,
    source: reading.source,
    reason: null,
    backgroundColor: null,
    palette: { theme, origin: "detected" },
  });
});

test("shows the measured background and the explicit palette separately", () => {
  const input = { ...runtime, colorTheme: "dark" as const };
  const reading = { source: "Sample measurement", luminance: 1, backgroundColor: "#ffffff" };
  const text = formatTerminalThemeReport(input, false, reading);
  expect(text).toMatch(/^Terminal theme +Light \(Sample measurement\)$/m);
  expect(text).toMatch(/^Background color +#ffffff$/m);
  expect(text).toMatch(/^Palette +Dark \(explicit\)$/m);
  expect(JSON.parse(formatTerminalThemeReport(input, true, reading))).toEqual({
    theme: "light",
    source: reading.source,
    reason: null,
    backgroundColor: "#ffffff",
    palette: { theme: "dark", origin: "explicit" },
  });
});

test("formats the unavailable report and its fallback palette", () => {
  const text = formatTerminalThemeReport(runtime, false);
  const json = formatTerminalThemeReport(runtime, true);
  expect(text).toMatch(/^Terminal theme +Not reported$/m);
  expect(text).toMatch(/^Detection +Background unavailable$/m);
  expect(text).toMatch(/^Palette +Dark \(fallback\)$/m);
  expect(JSON.parse(json)).toEqual({
    theme: "unknown",
    source: null,
    reason: "Background unavailable",
    backgroundColor: null,
    palette: { theme: "dark", origin: "fallback" },
  });
  for (const luminance of [NaN, Infinity, -0.1, 1.1]) {
    const invalid = { source: "Sample measurement", luminance, backgroundColor: "#ffffff" };
    expect(formatTerminalThemeReport(runtime, false, invalid)).toBe(text);
    expect(formatTerminalThemeReport(runtime, true, invalid)).toBe(json);
  }
});
