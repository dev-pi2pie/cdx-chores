import type { DecodeResult, Position } from "./types";

export function decodeStructuredData(bytes: Uint8Array): DecodeResult {
  const [a, b, c, d] = bytes;
  if (
    (a === 0xff && b === 0xfe) ||
    (a === 0xfe && b === 0xff) ||
    (a === 0 && b === 0 && c === 0xfe && d === 0xff)
  )
    return { ok: false, code: "unsupported-encoding" };
  let text: string;
  try {
    // Expose the first BOM so that a second one cannot pass unnoticed.
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return { ok: false, code: "invalid-utf8" };
  }
  if (text.startsWith("\ufeff\ufeff")) return { ok: false, code: "repeated-bom" };
  return { ok: true, text: text.startsWith("\ufeff") ? text.slice(1) : text };
}

export function createPositionLookup(text: string): (offset: number) => Position {
  const starts = [0];
  const length = text.length;
  for (let i = 0; i < length; i++) {
    if (text[i] === "\r" && text[i + 1] === "\n") i++;
    if (text[i] === "\r" || text[i] === "\n") starts.push(i + 1);
  }
  return (offset) => {
    if (!Number.isInteger(offset) || offset < 0 || offset > length)
      throw new RangeError("Invalid source offset");
    let low = 0,
      high = starts.length;
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2);
      if (starts[mid]! <= offset) low = mid;
      else high = mid;
    }
    return { line: low + 1, column: offset - starts[low]! + 1 };
  };
}
