import { CliError } from "../errors";
import type { CliRuntime } from "../types";
import { rexBlockEndpoint } from "./rex/endpoint";
import { belongsToRexBlock, invocationTerminal } from "./rex/identity";
import type { DeclaredTerminalTheme } from "./terminal-theme";

export async function collectTerminalTheme(
  runtime: CliRuntime,
): Promise<DeclaredTerminalTheme | undefined> {
  const endpoint = rexBlockEndpoint(process.env, runtime.platform);
  if (!endpoint) return;
  const interrupt = new AbortController();
  const cancel = () =>
    interrupt.abort(
      new CliError("Operation cancelled.", { code: "PROCESS_CANCELLED", exitCode: 130 }),
    );
  const signal = AbortSignal.any([interrupt.signal, AbortSignal.timeout(1300)]);
  process.once("SIGINT", cancel);
  try {
    const device = invocationTerminal(runtime);
    if (!device) return;
    const { readRexBlockScheme } = await import("./rex/reader");
    const theme = await readRexBlockScheme(endpoint, signal, (processes) =>
      belongsToRexBlock(device, runtime.platform, processes, signal),
    );
    if (theme) return { theme, source: "Rex block" };
  } catch {
    interrupt.signal.throwIfAborted();
  } finally {
    process.off("SIGINT", cancel);
  }
}
