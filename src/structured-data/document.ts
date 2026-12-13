import type { Diagnostic, Origin, ParserLimits, Result, Span } from "./types";

// Metadata mirrors the value tree. Only containers have children, with a
// numeric index for arrays and a decoded string key for objects.
export type Entry = {
  value: unknown;
  origin: Origin;
  children?: Map<string | number, Entry>;
};

export type Container = Entry & {
  value: Record<string, unknown> | unknown[];
  children: Map<string | number, Entry>;
  depth: number;
};

export function attach(parent: Container, key: string, child: Entry) {
  if (Array.isArray(parent.value) || typeof key !== "string")
    throw new TypeError("Expected an object member");
  parent.value[key] = child.value;
  parent.children.set(key, child);
}

export function append(parent: Container, child: Entry) {
  if (!Array.isArray(parent.value)) throw new TypeError("Expected an array");
  const index = parent.value.length;
  parent.value.push(child.value);
  parent.children.set(index, child);
}

class ParseFailure {
  constructor(readonly diagnostic: Diagnostic) {}
}

export function fail(diagnostic: Diagnostic): never {
  throw new ParseFailure(diagnostic);
}

export function readDocument(read: () => Entry): Result {
  try {
    const root = read();
    return {
      ok: true,
      value: root.value,
      origin(path) {
        let entry: Entry | undefined = root;
        for (const key of path) {
          entry = entry.children?.get(key);
          if (!entry) return undefined;
        }
        return entry.origin;
      },
    };
  } catch (error) {
    if (error instanceof ParseFailure) return { ok: false, diagnostic: error.diagnostic };
    throw error;
  }
}

// Inclusive per-document budgets. The loader owns any cap on encoded bytes.
const defaults: ParserLimits = { depth: 32, numericTokenLength: 256, nodes: 65536 };

export class Budget {
  private nodes = 0;
  constructor(private readonly limits: ParserLimits = defaults) {
    for (const limit of [limits.depth, limits.numericTokenLength, limits.nodes]) {
      if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError("Invalid parser limit");
    }
  }
  private check(limit: keyof ParserLimits, count: number, at: Span) {
    const maximum = this.limits[limit];
    if (count > maximum) fail({ code: "limit", at, limit, maximum });
  }
  node(at: Span) {
    this.check("nodes", ++this.nodes, at);
  }
  numeric(at: Span) {
    this.check("numericTokenLength", at.end - at.start, at);
  }
  container(kind: "object" | "array", depth: number, at: Span): Container {
    this.check("depth", depth, at);
    this.node(at);
    return {
      value: kind === "array" ? [] : Object.create(null),
      origin: { kind },
      depth,
      children: new Map(),
    };
  }
}
