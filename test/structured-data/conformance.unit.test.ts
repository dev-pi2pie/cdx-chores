import { test } from "bun:test";
import { checkDefaults } from "./conformance/defaults";
import { checkExamples, checkLexemes } from "./conformance/examples";
import { checkJson, checkJsonc } from "./conformance/json";
import { checkToml } from "./conformance/toml";

test("TOML 1.1 manifest, typed values, spellings and failure boundaries", () => {
  checkToml();
});

test("JSONTestSuite outcomes account for policy differences and bounded scans", () => {
  checkJson();
});

test("JSONC comments and trailing commas preserve token boundaries", checkJsonc);

test("configuration examples preserve types, ordered cases and per-file origins", checkExamples);

test("default limits are inclusive and identify the first excess token", checkDefaults);

test(
  "source tokens, precision and decoded positions survive normalization in fixture comparisons",
  checkLexemes,
);
