import { append, attach, fail, type Container, type Entry } from "../document";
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

type State = "implicit" | "dotted" | "explicit" | "table-array";

// Only named tables and arrays of tables have definition state. All literal
// values, including inline tables and static arrays, are closed to traversal.
export class Tables {
  private readonly states = new WeakMap<Entry, State>();

  private create(r: Reader, target: Target, state: State) {
    const kind = state === "table-array" ? "array" : "object";
    const table = r.budget.container(kind, target.parent.depth + 1, target.key.span);
    this.states.set(table, state);
    define(target, table);
    return table;
  }

  private promote(table: Entry, key: Key, state: "explicit" | "dotted") {
    this.states.set(table, state);
    table.origin.key = key.span;
    return table as Container;
  }

  private descend(r: Reader, target: Target, via: "header" | "assignment"): Container {
    const { parent, key } = target;
    const previous = parent.children.get(key.name);
    if (!previous) return this.create(r, target, via === "header" ? "implicit" : "dotted");
    const state = this.states.get(previous);
    if (!state) conflict(key, previous, "definition-conflict");
    if (via === "assignment") {
      if (state === "implicit") return this.promote(previous, key, "dotted");
      if (state !== "dotted") conflict(key, previous, "definition-conflict");
    }
    if (state === "table-array") {
      // A successful array header always appends its element before the next statement.
      const elements = previous.children!;
      return elements.get(elements.size - 1) as Container;
    }
    return previous as Container;
  }

  private target(r: Reader, parent: Container, via: "header" | "assignment"): Target {
    let key: Key | undefined;
    for (const next of keyPath(r)) {
      if (key) parent = this.descend(r, { parent, key }, via);
      key = next;
    }
    if (!key) r.syntax();
    return { parent, key };
  }

  assignment(r: Reader, parent: Container): Target {
    const target = this.target(r, parent, "assignment");
    if (!r.take("=")) r.syntax();
    const previous = target.parent.children.get(target.key.name);
    if (previous) conflict(target.key, previous, "duplicate");
    horizontal(r);
    return target;
  }

  header(r: Reader, root: Container): Container {
    if (!r.take("[")) r.syntax();
    const array = r.take("[");
    const target = this.target(r, root, "header");
    if (!r.take("]") || (array && !r.take("]"))) r.syntax();
    const { parent, key } = target;
    const previous = parent.children.get(key.name);
    const state = previous && this.states.get(previous);
    if (array) {
      if (previous && state !== "table-array") conflict(key, previous, "definition-conflict");
      const list = (previous as Container | undefined) ?? this.create(r, target, "table-array");
      const table = r.budget.container("object", list.depth + 1, key.span);
      table.origin.key = key.span;
      append(list, table);
      return table;
    }
    if (!previous) return this.create(r, target, "explicit");
    if (state === "implicit") return this.promote(previous, key, "explicit");
    conflict(
      key,
      previous,
      state === "explicit" || state === "dotted" ? "duplicate" : "definition-conflict",
    );
  }
}
