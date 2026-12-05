import { expect, test } from "bun:test";
import { rexBlockEndpoint } from "../../../src/cli/doctor/rex/endpoint";
import { RexInitialTheme } from "../../../src/cli/doctor/rex/stream";
import { formatTerminalThemeReport } from "../../../src/cli/doctor/terminal-theme";
import { createActionTestRuntime } from "../../helpers/cli-action-test-utils";

const block = "block:00000000-1111-2222-3333-444444444444";
const local = { REX_BLOCK: block, REX_SERVER: "unix:///test%20dir/rex.sock" };

test("resolves a Rex block only on its local transport", () => {
  expect(rexBlockEndpoint(local, "linux")).toEqual({ block, path: "/test dir/rex.sock" });
  expect(rexBlockEndpoint({ ...local, REX_SERVER: "npipe:////./pipe/rex-test" }, "win32")).toEqual({
    block,
    path: String.raw`\\.\pipe\rex-test`,
  });
  for (const env of [
    { ...local, REX_SERVER: "tcp://server:9000" },
    { ...local, REX_SERVER: "unix://server/sock" },
    { ...local, REX_SERVER: "unix:///%" },
    { ...local, REX_BLOCK: "focused" },
    { ...local, TMUX: "outer" },
  ])
    expect(rexBlockEndpoint(env, "darwin")).toBeUndefined();
  expect(
    rexBlockEndpoint({ ...local, REX_SERVER: String.raw`\\host\pipe\rex-test` }, "win32"),
  ).toBeUndefined();
});

function initial() {
  const buf = Buffer.alloc(32);
  buf[0] = 0x81;
  buf.writeBigUInt64LE(73n, 24);
  return new RexInitialTheme(buf);
}
function record(nonce: number, message: object) {
  return "\x1b_rex1;" + nonce + ";" + JSON.stringify(message) + "\x1b\\";
}
test("reads a fragmented declaration only after the initial resize on its own channel", () => {
  const parser = initial();
  const bytes = Buffer.from(
    record(73, { type: "theme", scheme: "dark" }) +
      record(73, { type: "resize" }) +
      record(37, { type: "theme", scheme: "dark" }) +
      record(73, { type: "future" }) +
      record(73, { type: "theme", scheme: "light", background: "#000000" }),
  );
  for (let i = 0; i < bytes.length - 1; i++)
    expect(parser.push(bytes.subarray(i, i + 1))).toBeUndefined();
  expect(parser.push(bytes.subarray(-1))).toBe("light");
});
test.each([{}, { background: "#ffffff" }, { scheme: "automatic" }])(
  "a missing or unsupported scheme cannot resolve from RGB",
  (fields) => {
    const parser = initial();
    expect(
      parser.push(
        Buffer.from(record(73, { type: "resize" }) + record(73, { type: "theme", ...fields })),
      ),
    ).toBeNull();
  },
);
test("rejects an invalid welcome or oversized control record", () => {
  expect(() => new RexInitialTheme(Buffer.alloc(32))).toThrow();
  const parser = initial();
  expect(() => parser.push(Buffer.from("\x1b_rex1;73;" + "x".repeat(65536)))).toThrow();
});
test("both report views credit a Rex declaration independently of a forced palette", () => {
  const { runtime } = createActionTestRuntime({ colorEnabled: false });
  const input = { ...runtime, colorTheme: "dark" as const };
  const reading = { theme: "light" as const, source: "Rex block" };
  const result = JSON.parse(formatTerminalThemeReport(input, true, reading));
  expect(result).toEqual({
    theme: "light",
    source: "Rex block",
    reason: null,
    backgroundColor: null,
    palette: { theme: "dark", origin: "explicit" },
  });
  const text = formatTerminalThemeReport(input, false, reading);
  expect(text).toMatch(/Terminal theme\s+Light \(Rex block\)/);
  expect(text).toMatch(/Palette\s+Dark \(explicit\)/);
  expect(text).not.toContain("Background color");
});
