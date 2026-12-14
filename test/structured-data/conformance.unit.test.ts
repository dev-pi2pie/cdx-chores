import { test } from "bun:test";
import { checkExamples, checkLexemes } from "./conformance/examples";
import { checkJson, checkJsonc } from "./conformance/json";
import { checkToml } from "./conformance/toml";

test("TOML export settings retain typed values and table boundaries", checkToml);

test(
  "JSON preserves scalar types and distinguishes decoding, syntax and depth failures",
  checkJson,
);

test("JSONC comments and trailing commas preserve token boundaries", checkJsonc);

test("configuration examples preserve types, ordered cases and per-file origins", checkExamples);

test("numeric and temporal tokens preserve spelling and source positions", checkLexemes);
