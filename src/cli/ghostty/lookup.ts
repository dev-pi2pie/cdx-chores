import { readFixedGhosttyTheme } from "./configuration";
import { ghosttyLaunch } from "./launch";

// A mounted configuration directory may stall inside the OS. Keep file and
// process lookup in this disposable child so even a short CLI can exit on time.
if (process.connected) process.once("disconnect", () => process.exit(0));

async function read() {
  const binDir = process.argv[2];
  if (!binDir || !process.send) return;
  const signal = AbortSignal.timeout(300);
  const owner = await ghosttyLaunch(binDir, process.platform, signal);
  if (owner)
    return readFixedGhosttyTheme(owner.launch, owner.directories, process.platform, signal);
}

void read().then(
  (theme) => process.send?.(theme ?? null),
  () => process.send?.(null),
);
