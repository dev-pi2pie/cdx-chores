import { append, type Container, type Entry } from "../document";
import type { Reader } from "../reader";
import { readScalar } from "./scalars";
import { define, type Tables } from "./tables";
import { skipTrivia } from "./trivia";

export function readValue(r: Reader, tables: Tables, parentDepth: number): Entry {
  const stack: Container[] = [];
  function open(depth: number): Entry {
    const c = r.peek();
    if (c !== "[" && c !== "{") return readScalar(r);
    const entry = r.budget.container(c === "[" ? "array" : "object", depth + 1, r.span());
    entry.origin.value = { start: r.pos, end: ++r.pos };
    stack.push(entry);
    return entry;
  }

  const root = open(parentDepth);
  while (stack.length) {
    const parent = stack[stack.length - 1]!;
    const array = parent.origin.kind === "array";
    skipTrivia(r);
    const hasItems = parent.children.size > 0;
    const comma = hasItems && r.take(",");
    if (comma) skipTrivia(r);
    if (r.take(array ? "]" : "}")) {
      parent.origin.value!.end = r.pos;
      stack.pop();
      continue;
    }
    if (hasItems && !comma) r.syntax();
    if (array) {
      append(parent, open(parent.depth));
    } else {
      const target = tables.assignment(r, parent);
      define(target, open(target.parent.depth));
    }
  }
  return root;
}
