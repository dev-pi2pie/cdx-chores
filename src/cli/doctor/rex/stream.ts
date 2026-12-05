import type { TerminalTheme } from "../../palette";

// A binary snapshot precedes the server's nonce-tagged terminal messages.
// Keep only a partial marker or message as WebSocket chunks arrive.
export class RexInitialTheme {
  private pending = "";
  private resized = false;
  private readonly prefix: string;

  constructor(welcome: Buffer) {
    if (welcome.length !== 32 || welcome[0] !== 0x81 || welcome.readBigUInt64LE(24) === 0n)
      throw new Error("Invalid Rex data welcome");
    this.prefix = "\x1b_rex1;" + welcome.readBigUInt64LE(24) + ";";
  }

  // undefined means more data is needed. null is a theme without a declaration.
  push(chunk: Buffer): TerminalTheme | null | undefined {
    this.pending += chunk.toString("latin1");
    for (;;) {
      const start = this.pending.indexOf(this.prefix);
      if (start < 0) {
        this.pending = this.pending.slice(1 - this.prefix.length);
        return;
      }
      const body = start + this.prefix.length;
      const end = this.pending.indexOf("\x1b\\", body);
      if (end < 0) {
        this.pending = this.pending.slice(start);
        if (this.pending.length > 65536) throw new Error("Oversized Rex message");
        return;
      }
      if (end - body > 65536) throw new Error("Oversized Rex message");
      const message = JSON.parse(this.pending.slice(body, end));
      this.pending = this.pending.slice(end + 2);
      if (message?.type === "resize") this.resized = true;
      if (message?.type === "theme" && this.resized)
        return message.scheme === "light" || message.scheme === "dark" ? message.scheme : null;
    }
  }
}
