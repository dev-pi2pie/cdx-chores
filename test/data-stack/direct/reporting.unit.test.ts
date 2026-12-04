import { describe, expect, test } from "bun:test";

import { renderDataStackUnionByNameAliasWarning } from "../../../src/cli/actions/data-stack/reporting";
import { createCapturedRuntime } from "../../helpers/cli-test-utils";
import { stripAnsi } from "../../helpers/ansi";

const ANSI_START = `${String.fromCharCode(27)}[`;

describe("data stack alias warning rendering", () => {
  test("bolds and colors only the canary-alias warning label on eligible stderr", () => {
    const { runtime, stderr } = createCapturedRuntime();
    (runtime.stderr as NodeJS.WritableStream & { isTTY?: boolean }).isTTY = true;

    renderDataStackUnionByNameAliasWarning(runtime);

    expect(stderr.text).toBe(
      "\u001b[4mWarning:\u001b[24m --union-by-name is a canary compatibility alias. Use --schema-mode union-by-name.\n",
    );
    expect(stripAnsi(stderr.text)).toBe(
      "Warning: --union-by-name is a canary compatibility alias. Use --schema-mode union-by-name.\n",
    );
    expect(stderr.text.slice(stderr.text.indexOf(" --union"))).not.toContain(ANSI_START);
  });
});
