import { on, once } from "node:events";
import { createConnection } from "node:net";
import WebSocket from "ws";

import type { TerminalTheme } from "../../palette";
import type { RexProcesses } from "./identity";
import { RexInitialTheme } from "./stream.ts";

const maxBytes = 4 * 1024 * 1024;

interface Channel {
  send: (data: string | Buffer) => void;
  receive: () => Promise<Buffer>;
}

async function withChannel<T>(
  path: string,
  route: "control" | "data",
  protocol: string,
  signal: AbortSignal,
  use: (channel: Channel) => Promise<T>,
): Promise<T> {
  signal.throwIfAborted();
  const options = {
    createConnection: () => createConnection(path),
    perMessageDeflate: false,
    maxPayload: maxBytes,
    closeTimeout: 100,
  };
  const socket = new WebSocket("ws://rex/api/" + route, protocol, options);
  // Terminating an incomplete upgrade can emit an error after the iterator closes.
  socket.on("error", () => {});
  const messages = on(socket, "message", { signal, close: ["close"] });
  let received = 0;
  try {
    await once(socket, "open", { signal });
    return await use({
      send(data) {
        socket.send(data);
      },
      async receive() {
        signal.throwIfAborted();
        const frame = await messages.next();
        if (frame.done) throw new Error("Rex closed the channel");
        const [bytes, binary] = frame.value;
        if (!Buffer.isBuffer(bytes) || binary !== (route === "data"))
          throw new Error("Invalid Rex frame");
        received += bytes.length;
        if (received > maxBytes) throw new Error("Rex inspection limit reached");
        return bytes;
      },
    });
  } finally {
    await messages.return?.();
    if (socket.readyState === WebSocket.OPEN) socket.close(1000);
    else if (socket.readyState === WebSocket.CONNECTING) socket.terminate();
  }
}

export async function readRexBlockScheme(
  endpoint: { path: string; block: string },
  signal: AbortSignal,
  matchesTerminal: (processes: RexProcesses) => Promise<boolean>,
): Promise<TerminalTheme | undefined> {
  const { path, block } = endpoint;
  return withChannel(path, "control", "rex.control.v1", signal, async (control) => {
    control.send(
      JSON.stringify({
        type: "hello",
        api_revision: 31,
        api_min_revision: 31,
        client: { kind: "cli", name: "cdx-chores" },
      }),
    );
    const welcome = JSON.parse((await control.receive()).toString());
    if (welcome?.type !== "welcome" || welcome.api_revision !== 31) return;

    let sequence = 0;
    async function request(method: string, payload: object) {
      const id = String(++sequence);
      control.send(JSON.stringify({ type: "request", id, method, payload }));
      for (;;) {
        const message = JSON.parse((await control.receive()).toString());
        if (message?.type !== "response" || message.id !== id) continue;
        if (message.error || !message.payload) throw new Error("Rex request unavailable");
        return message.payload;
      }
    }
    const resolved = await request("target.resolve", {
      kinds: ["block"],
      context: { block_id: block },
      queries: [block],
    });
    const match = resolved.results?.[0];
    if (match?.status !== "resolved" || match.target?.block_id !== block) return;
    const session = match.target.session_id;
    if (typeof session !== "string" || !session.startsWith("session:")) return;
    await request("session.attach", { session_id: session });
    const processes = await request("com.superlogical.terminal.process", {
      session_id: session,
      block_id: block,
      args: {},
    });
    if (!(await matchesTerminal(processes))) return;
    const protocol = "rex.data.terminal.v1";
    const { ticket } = await request("data.connect", {
      session_id: session,
      block_id: block,
      data_ref_id: "terminal",
      subprotocol: protocol,
    });
    if (typeof ticket !== "string" || !/^[\w-]{22}$/u.test(ticket)) return;
    return withChannel(path, "data", protocol, signal, async (data) => {
      data.send(Buffer.concat([Buffer.from([1]), Buffer.from(ticket, "base64url")]));
      const initial = new RexInitialTheme(await data.receive());
      for (;;) {
        const scheme = initial.push(await data.receive());
        if (scheme !== undefined) return scheme ?? undefined;
      }
    });
  });
}
