import { constants, type BigIntStats } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import {
  decodeStructuredData,
  parseStructuredData,
  type DecodeResult,
  type Format,
  type Result,
} from "../../structured-data";
import {
  discover,
  type CandidateInfo,
  type Discovery,
  type Probe,
  type SourceInfo,
} from "./discovery";
import type { DiscoveryInput, FileSource } from "./paths";

export const configurationByteLimit = 1024 * 1024;

type FileFailure =
  | {
      code:
        | "inspection"
        | "drive-relative"
        | "unsupported-format"
        | "unavailable"
        | "not-regular"
        | "read"
        | "changed";
    }
  | { code: "format-conflict"; other: CandidateInfo }
  | { code: "bytes"; maximum: number }
  | Extract<DecodeResult, { ok: false }>;

export type LoadedFile = { source: FileSource; alias: string } & (
  | { failure: FileFailure }
  | { format: Format; text: string; result: Result }
);

export interface ConfigurationLoad {
  discovery: Discovery;
  files: LoadedFile[];
}

type Opened = {
  info: SourceInfo;
  format: Format;
  handle: FileHandle;
  stat: BigIntStats;
};

// Bound the read even if the file grows after stat. A short read is not EOF.
async function readFile(file: Opened, maximum: number): Promise<LoadedFile> {
  const { handle, stat, info, format } = file;
  const site = { source: info.source, alias: info.selected!.alias };
  if (stat.size > maximum) return { ...site, failure: { code: "bytes", maximum } };
  const size = Number(stat.size);
  const buffer = Buffer.allocUnsafe(size + 1);
  let length = 0;
  try {
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, null);
      if (!bytesRead) break;
      length += bytesRead;
    }
  } catch {
    return { ...site, failure: { code: "read" } };
  }
  if (length > maximum) return { ...site, failure: { code: "bytes", maximum } };
  if (length !== size) return { ...site, failure: { code: "changed" } };
  const decoded = decodeStructuredData(buffer.subarray(0, length));
  if (!decoded.ok) return { ...site, failure: decoded };
  return { ...site, format, text: decoded.text, result: parseStructuredData(decoded.text, format) };
}

export async function loadConfiguration(
  input: Exclude<DiscoveryInput, { mode: "combined" }>,
  options: { probe?: Probe; inspectShadowed?: boolean; byteLimit?: number } = {},
): Promise<ConfigurationLoad> {
  const maximum = options.byteLimit ?? configurationByteLimit;
  if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > configurationByteLimit)
    throw new RangeError("Invalid configuration byte limit");
  const { evidence, searches } = await discover(input, options.probe, options.inspectShadowed);
  const files: LoadedFile[] = [];
  const handles: FileHandle[] = [];
  const opened: Opened[] = [];
  try {
    for (const { info, selected } of searches) {
      if (!info.selected) continue;
      const site = { source: info.source, alias: info.selected.alias };
      if (!selected) {
        files.push({ ...site, failure: { code: "inspection" } });
        continue;
      }
      if (selected.filename === null) {
        files.push({ ...site, failure: { code: "drive-relative" } });
        continue;
      }
      if (!selected.format) {
        files.push({ ...site, failure: { code: "unsupported-format" } });
        continue;
      }
      try {
        const handle = await open(
          selected.filename,
          constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY,
        );
        handles.push(handle);
        const stat = await handle.stat({ bigint: true });
        if (!stat.isFile()) files.push({ ...site, failure: { code: "not-regular" } });
        else opened.push({ info, format: selected.format, handle, stat });
      } catch {
        files.push({ ...site, failure: { code: "unavailable" } });
      }
    }
    // Only automatic mode can open two files, always user then project.
    const [user, project] = opened;
    if (
      user &&
      project &&
      user.stat.dev === project.stat.dev &&
      user.stat.ino === project.stat.ino
    ) {
      user.info.state = "shared";
      if (user.format !== project.format) {
        files.push({
          source: "project",
          alias: project.info.selected!.alias,
          failure: { code: "format-conflict", other: user.info.selected! },
        });
      } else {
        files.push(await readFile(project, maximum));
      }
    } else {
      for (const file of opened) files.push(await readFile(file, maximum));
    }
  } finally {
    await Promise.all(handles.map((handle) => handle.close()));
  }
  return { discovery: evidence, files };
}
