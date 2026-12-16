import type { Reader } from "../reader";

const escapes: Record<string, string> = {
  b: "\b",
  t: "\t",
  n: "\n",
  f: "\f",
  r: "\r",
  e: "\x1b",
  '"': '"',
  "\\": "\\",
};

export function newline(r: Reader) {
  if (r.peek() === "\r" && r.peek(1) === "\n") r.pos++;
  return r.take("\n");
}

export function horizontal(r: Reader) {
  while (r.peek() === " " || r.peek() === "\t") r.pos++;
}

function escape(r: Reader, multiline: boolean): string {
  const start = r.pos;
  if (multiline && /[ \t\r\n]/.test(r.peek())) {
    horizontal(r);
    if (!newline(r)) r.syntax(start);
    do {
      horizontal(r);
    } while (newline(r));
    return "";
  }
  const c = r.peek();
  if (Object.hasOwn(escapes, c)) {
    r.pos++;
    return escapes[c]!;
  }
  const digits = c === "x" ? 2 : c === "u" ? 4 : c === "U" ? 8 : 0;
  if (!digits) r.syntax();
  r.pos++;
  const hex = r.text.slice(r.pos, r.pos + digits);
  if (hex.length !== digits || !/^[0-9a-fA-F]+$/.test(hex)) r.syntax();
  const point = Number.parseInt(hex, 16);
  if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) r.syntax(start);
  r.pos += digits;
  return String.fromCodePoint(point);
}

// Raw text can also come directly from a JavaScript caller, without decoding.
export function advanceText(r: Reader) {
  const point = r.text.codePointAt(r.pos);
  if (
    point === undefined ||
    (point < 32 && point !== 9) ||
    point === 127 ||
    (point >= 0xd800 && point <= 0xdfff)
  )
    r.syntax();
  r.pos += point > 0xffff ? 2 : 1;
}

// The caller distinguishes a string value from a quoted key.
export function readString(r: Reader, allowMultiline: boolean): string {
  const quote = r.peek();
  if (quote !== "'" && quote !== '"') r.syntax();
  r.pos++;
  const multi = allowMultiline && r.peek() === quote && r.peek(1) === quote;
  if (multi) {
    r.pos += 2;
    newline(r);
  }
  let start = r.pos;
  let value = "";
  while (r.pos < r.text.length) {
    const c = r.peek();
    if (c === quote) {
      const end = r.pos++;
      if (!multi) return value + r.text.slice(start, end);
      if (r.peek() !== quote || r.peek(1) !== quote) continue;
      r.pos += 2;
      // One or two extra quotes before the closing delimiter belong to the value.
      if (r.take(quote)) r.take(quote);
      return value + r.text.slice(start, r.pos - 3);
    }
    if (c === "\\" && quote === '"') {
      value += r.text.slice(start, r.pos);
      r.pos++;
      value += escape(r, multi);
      start = r.pos;
    } else if (multi && newline(r)) {
      // Leave the original LF or CRLF in the slice.
    } else {
      advanceText(r);
    }
  }
  r.syntax();
}
