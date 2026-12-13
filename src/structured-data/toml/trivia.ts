import type { Reader } from "../reader";
import { advanceText, horizontal, newline } from "./strings";

// Stop before the next statement or list item. A bare CR is always invalid.
export function endOfLine(r: Reader): boolean {
  horizontal(r);
  if (r.take("#")) {
    while (r.peek() && r.peek() !== "\n" && r.peek() !== "\r") advanceText(r);
  }
  if (newline(r)) return true;
  if (r.peek() === "\r") r.syntax();
  return false;
}

export function skipTrivia(r: Reader) {
  while (endOfLine(r)) {
    // Consume blank and comment-only lines.
  }
}
