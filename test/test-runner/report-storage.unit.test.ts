import { describe, expect, test } from "bun:test";

import { isReportFresh, isUnchangedReport } from "../../scripts/testing/reports/report-storage.ts";

const ticket = { earliestMtimeMs: 10 };

function writeAt(time: bigint) {
  return {
    dev: 1n,
    ino: 42n,
    nlink: 1n,
    size: 100n,
    mtimeNs: time,
    ctimeNs: time,
  };
}

describe("JUnit report freshness", () => {
  test("retains the one-millisecond cutoff without independent creation evidence", () => {
    expect(isReportFresh(ticket, writeAt(8_999_999n))).toBe(false);
    expect(isReportFresh(ticket, writeAt(9_000_000n))).toBe(true);
    expect(isReportFresh(ticket, writeAt(9_000_001n))).toBe(true);
  });

  test("only the exclusive writer can prove creation across ambiguous clock ticks", () => {
    // A file staged at or after an 8 ms clock sample can share every timestamp
    // with a fresh write. The second case reproduces the observed 1.417659 ms lag.
    for (const time of [8_000_000n, 8_582_341n]) {
      const file = { ...writeAt(time), birthtimeNs: time };
      expect(isReportFresh(ticket, file)).toBe(false);
      expect(isReportFresh({ ...ticket, written: file }, file)).toBe(true);
    }
  });

  test("rejects replacement or backdating even if the new timestamp meets the cutoff", () => {
    const file = writeAt(10_000_000n);
    const owned = { ...ticket, written: file };
    expect(isReportFresh(owned, { ...file, ino: file.ino + 1n })).toBe(false);
    expect(isReportFresh(owned, { ...file, mtimeNs: file.mtimeNs - 1n })).toBe(false);
  });
});

test("detects report replacement and changes to either snapshot taken after reading", () => {
  const before = writeAt(8_000_000n);
  expect(isUnchangedReport(before, { ...before })).toBe(true);
  for (const key of ["dev", "ino", "nlink", "size", "mtimeNs", "ctimeNs"] as const) {
    expect(isUnchangedReport(before, { ...before, [key]: before[key] + 1n })).toBe(false);
  }
});
