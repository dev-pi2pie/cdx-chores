import { randomUUID } from "node:crypto";
import { constants, type BigIntStats } from "node:fs";
import { lstat, open } from "node:fs/promises";

import {
  assertRunParent,
  assertRunPath,
  runPath,
  type RunContext,
} from "../ownership/run-context.ts";
import { validateJUnitReport, type JUnitSummary } from "./report-validation.ts";
import type { Suite } from "../suites/selection.ts";

export interface ReportTicket {
  readonly path: string;
  readonly relativePath: string;
  readonly earliestMtimeMs: number;
  readonly reference: Pick<BigIntStats, "dev" | "mtimeNs">;
  /** In-process producers can prove exclusive creation even on a shared clock tick. */
  readonly write: (xml: string) => Promise<void>;
  readonly written?: ReportSnapshot;
}

// Sample the filesystem clock before the final absence check. The run owns this
// empty marker and removes it with the suite's scratch directory.
async function sampleClock(context: RunContext, suite: Suite): Promise<ReportTicket["reference"]> {
  const path = runPath(context, `scratch/${suite}/report-clock-${randomUUID()}`);
  assertRunParent(context, path);
  const marker = await open(path, "wx", 0o600);
  try {
    const { dev, mtimeNs } = await marker.stat({ bigint: true });
    return Object.freeze({ dev, mtimeNs });
  } finally {
    await marker.close();
  }
}

/** A report must be absent immediately before its test process is launched. */
export async function prepareReport(context: RunContext, suite: Suite): Promise<ReportTicket> {
  if (!context.suites.includes(suite)) throw new Error("Report suite does not belong to this run.");
  const relativePath = "results/" + suite + ".junit.xml";
  const path = runPath(context, relativePath);
  const reference = await sampleClock(context, suite);
  assertRunParent(context, path);
  try {
    await lstat(path);
    throw new Error("Refusing a pre-existing test report: " + relativePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  let written: ReportSnapshot | undefined;
  return Object.freeze({
    path,
    relativePath,
    earliestMtimeMs: Date.now(),
    reference,
    get written() {
      return written;
    },
    async write(xml: string) {
      assertRunParent(context, path);
      const file = await open(path, "wx", 0o600);
      try {
        await file.writeFile(xml);
        written = Object.freeze(await file.stat({ bigint: true }));
      } finally {
        await file.close();
      }
    },
  });
}

export function isReportFresh(
  {
    earliestMtimeMs,
    reference,
    written,
  }: Pick<ReportTicket, "earliestMtimeMs" | "reference" | "written">,
  file: ReportSnapshot & Pick<BigIntStats, "birthtimeNs">,
): boolean {
  if (written) return isUnchangedReport(written, file);
  if (file.mtimeNs >= BigInt(earliestMtimeMs - 1) * 1_000_000n) return true;
  // Without a producer snapshot, a file moved into place in the same clock
  // tick as the marker cannot be distinguished from a new report.
  return (
    file.dev === reference.dev &&
    file.birthtimeNs > reference.mtimeNs &&
    file.birthtimeNs <= file.mtimeNs &&
    file.ctimeNs === file.mtimeNs
  );
}

type ReportSnapshot = Pick<BigIntStats, "dev" | "ino" | "nlink" | "size" | "mtimeNs" | "ctimeNs">;

export function isUnchangedReport(before: ReportSnapshot, current: ReportSnapshot): boolean {
  return (
    current.dev === before.dev &&
    current.ino === before.ino &&
    current.nlink === 1n &&
    current.size === before.size &&
    current.mtimeNs === before.mtimeNs &&
    current.ctimeNs === before.ctimeNs
  );
}

/** Consume one bounded, fresh, stable regular file without following symbolic links. */
export async function readReport(
  context: RunContext,
  ticket: ReportTicket,
  selected: readonly string[],
): Promise<JUnitSummary> {
  if (ticket.path !== runPath(context, ticket.relativePath))
    throw new Error("Invalid report owner.");
  assertRunPath(context, ticket.relativePath);
  const file = await open(ticket.path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await file.stat({ bigint: true });
    if (
      !before.isFile() ||
      before.nlink !== 1n ||
      before.size <= 0n ||
      before.size > 64n * 1024n * 1024n
    ) {
      throw new Error("Test report must be a nonempty, bounded independent regular file.");
    }
    if (!isReportFresh(ticket, before)) throw new Error("Test report is stale.");
    const xml = await file.readFile("utf8");
    const after = await file.stat({ bigint: true });
    assertRunPath(context, ticket.relativePath);
    const current = await lstat(ticket.path, { bigint: true });
    if (!isUnchangedReport(before, after) || !isUnchangedReport(before, current)) {
      throw new Error("Test report changed while being consumed.");
    }
    return validateJUnitReport(xml, selected);
  } finally {
    await file.close();
  }
}
