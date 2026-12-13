import type { Reader } from "../reader";
import type { Span } from "../types";
import { horizontal, readString } from "./strings";

export type Key = { name: string; span: Span };

export function readKey(r: Reader): Key {
  horizontal(r);
  const start = r.pos;
  let name: string;
  if (r.peek() === '"' || r.peek() === "'") {
    name = readString(r, false);
  } else {
    while (/[a-zA-Z0-9_-]/.test(r.peek())) r.pos++;
    if (r.pos === start) r.syntax();
    name = r.text.slice(start, r.pos);
  }
  const end = r.pos;
  horizontal(r);
  return { name, span: { start, end } };
}

// Consume paths lazily so each parent can be checked against the depth budget.
export function* keyPath(r: Reader): Generator<Key> {
  do {
    yield readKey(r);
  } while (r.take("."));
}
