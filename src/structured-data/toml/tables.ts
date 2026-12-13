import { attach, fail, type Container, type Entry } from "../document";
import type { Reader } from "../reader";
import { keyPath, type Key } from "./keys";
import { horizontal } from "./strings";

type Target = { parent: Container; key: Key };

export function define({ parent, key }: Target, entry: Entry) {
  entry.origin.key = key.span;
  attach(parent, key.name, entry);
}

function conflict(key: Key, previous: Entry, code: "definition-conflict" | "duplicate"): never {
  fail({ code, at: key.span, firstDefinition: previous.origin.key! });
}

// Only tables created by a dotted path can be extended by another assignment.
// A nested inline table is a complete value, even if it has no members.
export class Tables {
  private readonly dotted = new WeakSet<Entry>();

  private descend(r: Reader, parent: Container, key: Key): Container {
    const previous = parent.children.get(key.name);
    if (previous) {
      if (!this.dotted.has(previous)) conflict(key, previous, "definition-conflict");
      return previous as Container;
    }
    const table = r.budget.container("object", parent.depth + 1, key.span);
    this.dotted.add(table);
    define({ parent, key }, table);
    return table;
  }

  assignment(r: Reader, parent: Container): Target {
    let key: Key | undefined;
    for (const next of keyPath(r)) {
      if (key) parent = this.descend(r, parent, key);
      key = next;
    }
    if (!key || !r.take("=")) r.syntax();
    const previous = parent.children.get(key.name);
    if (previous) conflict(key, previous, "duplicate");
    horizontal(r);
    return { parent, key };
  }
}
