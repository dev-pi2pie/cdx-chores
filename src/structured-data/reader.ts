import { Budget, fail, type Entry } from "./document";
import type { ParserLimits, Span } from "./types";

export class Reader {
  pos = 0;
  readonly budget: Budget;
  constructor(
    readonly text: string,
    limits?: ParserLimits,
  ) {
    this.budget = new Budget(limits);
  }
  peek(offset = 0) {
    return this.text.charAt(this.pos + offset);
  }
  take(c: string) {
    if (this.peek() !== c) return false;
    this.pos++;
    return true;
  }
  span(start = this.pos): Span {
    return { start, end: Math.min(start + 1, this.text.length) };
  }
  syntax(start = this.pos): never {
    fail({ code: "syntax", at: this.span(start) });
  }
}

export function integerValue(raw: string): number | bigint {
  const exact = BigInt(raw);
  const n = Number(exact);
  return Number.isSafeInteger(n) ? n : exact;
}

export function scalar(
  kind: "integer" | "float" | "boolean" | "null" | "string",
  value: unknown,
  start: number,
  end: number,
): Entry {
  return { value, origin: { kind, value: { start, end } } };
}
