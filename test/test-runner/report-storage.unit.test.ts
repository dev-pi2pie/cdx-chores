import { describe, expect, test } from "bun:test";

import { isReportFresh, isUnchangedReport } from "../../scripts/testing/reports/report-storage.ts";

const reference = { dev: 1n, mtimeNs: 8_000_000n };
const ticket = { earliestMtimeMs: 10, reference };

function writeAt(time: bigint) {
  return {
    dev: reference.dev,
    ino: 42n,
    nlink: 1n,
    size: 100n,
    birthtimeNs: time,
    mtimeNs: time,
    ctimeNs: time,
  };
}

describe("JUnit report freshness", () => {
  test("retains the one-millisecond cutoff without independent creation evidence", () => {
    const file = { ...writeAt(9_000_000n), birthtimeNs: 0n };
    expect(isReportFresh(ticket, { ...file, mtimeNs: 8_999_999n })).toBe(false);
    expect(isReportFresh(ticket, file)).toBe(true);
    expect(isReportFresh(ticket, { ...file, mtimeNs: 9_000_001n })).toBe(true);
  });

  test("compares creation with the same filesystem's reference at nanosecond precision", () => {
    expect(isReportFresh(ticket, writeAt(reference.mtimeNs - 1n))).toBe(false);
    expect(isReportFresh(ticket, writeAt(reference.mtimeNs))).toBe(false);
    expect(isReportFresh(ticket, writeAt(reference.mtimeNs + 1n))).toBe(true);
    // A fresh Linux ARM64 write lagged its ticket by 1.417659 ms.
    const observed = writeAt(8_582_341n);
    expect(isReportFresh(ticket, observed)).toBe(true);
    expect(isReportFresh(ticket, { ...observed, dev: 2n })).toBe(false);
  });

  test("requires the exclusive writer's snapshot for an ambiguous clock tick", () => {
    const file = writeAt(reference.mtimeNs);
    const owned = { ...ticket, written: file };
    expect(isReportFresh(owned, file)).toBe(true);
    expect(isReportFresh(owned, { ...file, ino: file.ino + 1n })).toBe(false);
    expect(isReportFresh(owned, { ...file, mtimeNs: file.mtimeNs - 1n })).toBe(false);
  });

  test("rejects backdating even inside the interval between the two clocks", () => {
    const file = writeAt(8_750_000n);
    expect(isReportFresh(ticket, { ...file, ctimeNs: file.mtimeNs + 1n })).toBe(false);
    expect(isReportFresh(ticket, { ...file, birthtimeNs: file.mtimeNs + 1n })).toBe(false);
    expect(isReportFresh(ticket, { ...file, birthtimeNs: reference.mtimeNs - 1n })).toBe(false);
  });
});

test("detects report replacement and changes to either snapshot taken after reading", () => {
  const before = writeAt(8_000_000n);
  expect(isUnchangedReport(before, { ...before })).toBe(true);
  for (const key of ["dev", "ino", "nlink", "size", "mtimeNs", "ctimeNs"] as const) {
    expect(isUnchangedReport(before, { ...before, [key]: before[key] + 1n })).toBe(false);
  }
});
