import { lstat } from "node:fs/promises";
import {
  configurationPaths,
  explicitRole,
  type Candidate,
  type DiscoveryInput,
  type FileRole,
  type FileSource,
} from "./paths";

type Availability = "missing" | "present" | "inaccessible";
export type Probe = (filename: string) => Promise<Availability>;
const probe: Probe = async (filename) => {
  try {
    // A dangling link still wins the search. Its target is checked on open.
    await lstat(filename);
    return "present";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT" || code === "ENOTDIR" ? "missing" : "inaccessible";
  }
};

export type CandidateInfo = Omit<Candidate, "filename">;
export interface SourceInfo {
  source: FileSource;
  role?: FileRole;
  sharedWith?: FileSource;
  state: "skipped" | "unavailable" | "missing" | "inaccessible" | "selected" | "shared";
  selected?: CandidateInfo;
  candidates: CandidateInfo[];
  shadowed: CandidateInfo[];
}

async function search(
  source: FileSource,
  candidates: Candidate[],
  inspect: Probe,
  shadowed: boolean,
) {
  const info: SourceInfo = {
    source,
    state: candidates.length ? "missing" : "unavailable",
    candidates: candidates.map(({ alias, format }) => ({ alias, format })),
    shadowed: [],
  };
  let selected: Candidate | undefined;
  for (const candidate of candidates) {
    const availability =
      candidate.filename === null || source === "explicit"
        ? "present"
        : await inspect(candidate.filename);
    if (availability === "missing") continue;
    const { alias, format } = candidate;
    if (selected) {
      if (availability === "present") info.shadowed.push({ alias, format });
      continue;
    }
    info.selected = { alias, format };
    if (availability === "inaccessible") {
      info.state = "inaccessible";
      break;
    }
    selected = candidate;
    info.state = "selected";
    if (!shadowed) break;
  }
  return { info, selected };
}

export async function discover(input: DiscoveryInput, inspect = probe, shadowed = false) {
  const paths = configurationPaths(input);
  const searches = [];
  for (const source of ["user", "project"] as const) {
    const result = await search(source, paths[source], inspect, shadowed);
    if (input.mode === "disabled" || input.mode === "explicit") result.info.state = "skipped";
    if (result.info.selected) result.info.role = source;
    searches.push(result);
  }
  if (paths.explicit.length) {
    const result = await search("explicit", paths.explicit, inspect, false);
    if (result.selected) result.info.role = await explicitRole(input, result.selected, paths.user);
    searches.push(result);
  }
  const evidence = {
    mode: input.mode,
    platform: paths.platform,
    roots: paths.roots,
    sources: searches.map(({ info }) => info),
  };
  return { evidence, searches };
}

export type Discovery = Awaited<ReturnType<typeof discover>>["evidence"];
