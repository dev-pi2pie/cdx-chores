// Bundle this test entry point for Node. Run from the repository root.
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { checkDefaults } from "./conformance/defaults";
import { checkExamples, checkLexemes } from "./conformance/examples";
import { checkJson, checkJsonc } from "./conformance/json";
import { checkToml } from "./conformance/toml";

const directory = pathToFileURL(resolve("test/structured-data/fixtures") + sep);
const toml = checkToml(directory);
const json = checkJson(directory);
checkJsonc();
checkExamples();
checkLexemes();
checkDefaults();
console.log(
  JSON.stringify({
    node: process.version,
    toml,
    json,
    jsonc: "passed",
    examples: "passed",
    lexemes: "passed",
    defaults: "passed",
  }),
);
