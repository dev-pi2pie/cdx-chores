import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import { black, da1, query, white } from "./handoff-fixture.mjs";

const fixture = fileURLToPath(new URL("./handoff-fixture.mjs", import.meta.url));

export async function checkForegroundHandoff(withPty) {
  async function trial({ name, kind, fragments, late = "", expectedBytes }) {
    return withPty(
      async (pty) => {
        const child = pty.start([fixture, "session", kind ?? "ordinary"]);
        await pty.waitFor(kind === "control" ? "control-ready" : "probe-request:" + query);
        let size = 0;
        for (const [index, fragment] of fragments.entries()) {
          pty.write(fragment);
          size += fragment.length;
          if (index + 1 < fragments.length) await pty.waitFor("received=" + size + ";");
        }
        if (kind === "competing") {
          await pty.waitFor("earlier-ready");
          pty.write(black + da1 + "\x00");
        }
        const before = await pty.waitFor("next-ready");
        if (kind === "competing") {
          assert(before.includes("earlier=" + Buffer.from(black + da1).toString("hex") + ";"));
        }
        // The session starts this fresh reader only after collecting the probe's exit status.
        pty.write(late + "z\x00");
        const output = await pty.waitFor("trial-complete");
        assert.equal(await child.exited, 0, output);
        const hex = /next=([0-9a-f]*);/.exec(output)?.[1];
        assert.equal(hex, Buffer.from(expectedBytes, "latin1").toString("hex"), name);
        const [original, afterProbe, afterReader] = JSON.parse(/modes=([^\r\n]+)/.exec(output)[1]);
        console.log(
          name +
            ": exact tty mode after probe=" +
            (afterProbe === original) +
            ", after reader=" +
            (afterReader === original),
        );
        if (kind === "control") return;
        assert.equal(afterProbe, original, name);
        assert.equal(afterReader, original, name);
        const report = JSON.parse(/report=([^\r\n]+)/.exec(before)[1]);
        assert.equal(report.wire, fragments.join(""), name);
        console.log(name + ": " + report.theme + ", next reader (hex) " + hex);
        return report;
      },
      { foregroundSession: true },
    );
  }

  // Validate that unread kernel input survives all the same process and terminal mode transitions.
  await trial({ name: "unread key", kind: "control", fragments: ["!a"], expectedBytes: "az" });

  const ordered = await trial({
    name: "current white",
    fragments: [white, da1],
    expectedBytes: "z",
  });
  assert.equal(ordered.theme, "light");
  const stale = await trial({
    name: "earlier white, current black withheld",
    kind: "previous",
    fragments: [white, da1],
    late: black + da1,
    expectedBytes: black + da1 + "z",
  });
  assert.deepEqual(stale, ordered);
  const competing = await trial({
    name: "earlier client reads after probe",
    kind: "competing",
    fragments: [white, da1],
    expectedBytes: "z",
  });
  assert.deepEqual(competing, ordered);
  const keyed = await trial({
    name: "buffered keys",
    fragments: ["a" + black.slice(0, 8), black.slice(8), "b" + da1],
    expectedBytes: "z",
  });
  assert.equal(keyed.theme, "dark");
  assert.equal(keyed.keys, "ab");
  for (const [name, fragments, late, outcome] of [
    ["RGB after exit", [da1], black, "da1"],
    ["DA1 after exit", [black], da1, "timeout"],
    ["missing RGB", [da1], "", "da1"],
    ["missing DA1", [black], "", "timeout"],
    ["neither reply", [], "", "timeout"],
    ["interrupted, replies after exit", ["\x03"], black + da1, "interrupt"],
  ]) {
    const report = await trial({ name, kind: outcome, fragments, late, expectedBytes: late + "z" });
    assert.equal(report.theme, "unknown");
    assert.equal(report.outcome, outcome);
  }
  console.log("Reproduced failed foreground handoff; this candidate is unqualified.");
}
