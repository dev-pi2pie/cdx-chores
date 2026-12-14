import type { Entry } from "../document";
import { integerValue, Reader, scalar } from "../reader";
import { readString } from "./strings";
import { temporal } from "./temporal";

const based = /^(?:0x[\da-fA-F](?:_?[\da-fA-F])*|0o[0-7](?:_?[0-7])*|0b[01](?:_?[01])*)$/;
const decimal = /^[+-]?(?:0|[1-9](?:_?\d)*)(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)?$/;
const special = /^[+-]?(?:inf|nan)$/;

export function readScalar(r: Reader): Entry {
  const start = r.pos;
  r.budget.node(r.span());
  if (r.peek() === '"' || r.peek() === "'")
    return scalar("string", readString(r, true), start, r.pos);
  const prefix = r.text.slice(start, start + 5);
  const date = /^\d{4}-/.test(prefix);
  const clock = /^\d{2}:/.test(prefix);
  // A single space may separate a date and time inside one token.
  while (r.pos < r.text.length) {
    if (date && r.pos === start + 10 && r.peek() === " " && /\d/.test(r.peek(1))) r.pos++;
    else if (/[ \t\r\n,\]}#]/.test(r.peek())) break;
    else r.pos++;
  }
  if (start === r.pos) r.syntax();
  if (date || clock) {
    const value = temporal(r.text.slice(start, r.pos));
    if (!value) r.syntax(start);
    return scalar(value.kind, value, start, r.pos);
  }
  if (r.pos - start === 4 && r.text.startsWith("true", start))
    return scalar("boolean", true, start, r.pos);
  if (r.pos - start === 5 && r.text.startsWith("false", start))
    return scalar("boolean", false, start, r.pos);
  if (!/^[+\-\din]/.test(prefix)) r.syntax(start);
  r.budget.numeric({ start, end: r.pos });
  const raw = r.text.slice(start, r.pos);
  const base = based.test(raw);
  if (!base && !decimal.test(raw) && !special.test(raw)) r.syntax(start);
  if (!base && (/[eE.]/.test(raw) || special.test(raw)))
    return scalar("float", { kind: "float", raw }, start, r.pos);
  return scalar("integer", integerValue(raw.replaceAll("_", "")), start, r.pos);
}
