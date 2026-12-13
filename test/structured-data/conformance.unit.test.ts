import { test } from "bun:test";
import { checkToml } from "./conformance/toml";

test("TOML 1.1 manifest, typed values, spellings and failure boundaries", () => {
  checkToml();
});
