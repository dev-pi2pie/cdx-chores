import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";

// The server accepts the local reader's connection and never answers it.
export async function checkPaletteStartup(withPty, builtCli) {
  const dir = await mkdtemp("/tmp/cdx-palette-");
  const path = join(dir, "s");
  const server = createServer();
  const env = {
    ...process.env,
    REX_SERVER: path,
    REX_BLOCK: "block:00000000-0000-0000-0000-000000000001",
    CDX_CHORES_GHOSTTY_LAUNCH_HINT: undefined,
    NO_COLOR: undefined,
    TMUX: undefined,
    STY: undefined,
  };
  try {
    server.listen(path);
    await once(server, "listening");
    for (const mode of ["version", "menu", "interrupt"]) {
      await withPty(
        async (pty) => {
          const child = pty.start(mode === "menu" ? [builtCli] : [builtCli, "--version"], env);
          const [peer] = await once(server, "connection", { signal: AbortSignal.timeout(4500) });
          try {
            if (mode === "interrupt") {
              child.kill("SIGINT");
              assert.equal(await child.exited, 130);
              const output = await pty.waitFor("Operation cancelled.");
              assert(!output.includes("cdx-chores"));
            } else if (mode === "menu") {
              pty.write("\x1b[B");
              await pty.waitFor("Preview and convert tabular data");
              pty.write("\r");
              await pty.waitFor("Choose a data command");
              pty.write("\x1b");
              assert.equal(await child.exited, 0);
            } else {
              assert.equal(await child.exited, 0);
              assert((await pty.waitFor("ver.")).includes("\x1b[40m"));
            }
            console.log("Built palette startup passed:", mode);
          } finally {
            peer.destroy();
          }
        },
        { foregroundSession: true },
      );
    }
  } finally {
    await new Promise((done) => server.close(done));
    await rm(dir, { recursive: true, force: true });
  }
}
