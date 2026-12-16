import { readDocument } from "../document";
import { Reader } from "../reader";
import type { ParserLimits, Result } from "../types";
import { define, Tables } from "./tables";
import { endOfLine, skipTrivia } from "./trivia";
import { readValue } from "./values";

export function parseToml(text: string, limits?: ParserLimits): Result {
  const r = new Reader(text, limits);
  return readDocument(() => {
    const root = r.budget.container("object", 1, r.span());
    root.origin.value = { start: 0, end: text.length };
    const tables = new Tables();
    let current = root;
    skipTrivia(r);
    while (r.pos < text.length) {
      if (r.peek() === "[") {
        current = tables.header(r, root);
      } else {
        const target = tables.assignment(r, current);
        define(target, readValue(r, tables, target.parent.depth));
      }
      if (!endOfLine(r) && r.pos !== text.length) r.syntax();
      skipTrivia(r);
    }
    return root;
  });
}
