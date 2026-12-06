// Run with Bun to check how supplied readings and explicit choices resolve.
import assert from "node:assert/strict";
import { classifyLuminance } from "../../../src/cli/terminal-theme/luminance";
import { paletteFromReading, resolveCliPalette } from "../../../src/cli/palette";

const cutoff = Math.sqrt(0.0525) - 0.05;
assert.equal(classifyLuminance(cutoff - Number.EPSILON), "dark");
assert.equal(classifyLuminance(cutoff), "light");
const saved = { theme: "dark", source: "Saved profile", paletteOrigin: "iterm2-profile" } as const;
const live = { theme: "dark", source: "Session" } as const;
const supplied = resolveCliPalette("auto", "light");
const explicit = resolveCliPalette("light");
assert.deepEqual(resolveCliPalette(), { theme: "dark", origin: "fallback" });
assert.deepEqual(paletteFromReading(resolveCliPalette(), saved), {
  theme: "dark",
  origin: saved.paletteOrigin,
});
assert.deepEqual(paletteFromReading(supplied, saved), supplied);
assert.deepEqual(paletteFromReading(supplied, live), { theme: "dark", origin: "detected" });
assert.deepEqual(paletteFromReading(explicit, saved), explicit);
assert.deepEqual(paletteFromReading(explicit, live), explicit);
console.log("Palette selection and luminance boundary passed.");
