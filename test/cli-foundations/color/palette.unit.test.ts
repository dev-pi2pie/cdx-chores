import { expect, test } from "bun:test";

import { resolveCliPalette } from "../../../src/cli/palette";

test.each([
  [undefined, undefined, "dark", "fallback"],
  ["auto", undefined, "dark", "fallback"],
  ["auto", "light", "light", "detected"],
  ["auto", "dark", "dark", "detected"],
  ["light", "dark", "light", "explicit"],
  ["dark", "light", "dark", "explicit"],
] as const)("resolves %s with %s evidence", (choice, detected, theme, origin) => {
  expect(resolveCliPalette(choice, detected)).toEqual({
    theme,
    origin,
  });
});
