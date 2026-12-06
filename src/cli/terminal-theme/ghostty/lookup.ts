import { fileURLToPath } from "node:url";
import { readFixedGhosttyTheme } from "./configuration";
import { ghosttyLaunch } from "./launch";

// A mounted configuration directory may stall inside the OS. Keep file and
// process lookup in this disposable child so even a short CLI can exit on time.
export const workerUrl = new URL(import.meta.url);

async function read(binDir: string) {
  const signal = AbortSignal.timeout(300);
  const owner = await ghosttyLaunch(binDir, process.platform, signal);
  if (owner)
    return readFixedGhosttyTheme(owner.launch, owner.directories, process.platform, signal);
}

async function runGhosttyLookup(binDir: string) {
  process.once("disconnect", () => process.exit(0));
  const theme = await read(binDir).catch(() => undefined);
  process.send?.(theme ?? null);
}

if (process.connected && process.argv[1] === fileURLToPath(workerUrl) && process.argv[2]) {
  void runGhosttyLookup(process.argv[2]);
}
