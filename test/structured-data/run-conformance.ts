// Bundle this test entry point for Node.js.
import { checkExamples, checkLexemes } from "./conformance/examples";
import { checkJson, checkJsonc } from "./conformance/json";
import { checkToml } from "./conformance/toml";

checkToml();
checkJson();
checkJsonc();
checkExamples();
checkLexemes();
console.log(
  JSON.stringify({
    node: process.version,
    toml: "passed",
    json: "passed",
    jsonc: "passed",
    examples: "passed",
    lexemes: "passed",
  }),
);
