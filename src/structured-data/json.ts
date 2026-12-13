import { append, attach, fail, readDocument, type Container, type Entry } from "./document";
import { Reader, integerValue, scalar } from "./reader";
import type { ParserLimits, Result } from "./types";

export function parseJson(text: string, format: "json" | "jsonc", limits?: ParserLimits): Result {
  const reader = new JsonReader(text, format === "jsonc", limits);
  return readDocument(() => reader.read());
}

class JsonReader extends Reader {
  constructor(
    text: string,
    private readonly jsonc: boolean,
    limits?: ParserLimits,
  ) {
    super(text, limits);
  }

  private space() {
    while (this.pos < this.text.length) {
      const c = this.peek();
      if (c === " " || c === "\t" || c === "\r" || c === "\n") this.pos++;
      else if (this.jsonc && c === "/" && this.peek(1) === "/") {
        this.pos += 2;
        while (this.pos < this.text.length && this.peek() !== "\n" && this.peek() !== "\r")
          this.pos++;
      } else if (this.jsonc && c === "/" && this.peek(1) === "*") {
        const end = this.text.indexOf("*/", this.pos + 2);
        if (end < 0) this.syntax();
        this.pos = end + 2;
      } else break;
    }
  }

  private string(): string {
    const start = this.pos;
    if (!this.take('"')) this.syntax();
    while (this.pos < this.text.length) {
      if (this.take('"')) {
        // Decode a single verified token. Object construction must retain duplicate keys.
        return JSON.parse(this.text.slice(start, this.pos)) as string;
      }
      if (this.take("\\")) {
        if (this.take("u")) {
          for (let i = 0; i < 4; i++) {
            if (!/[0-9a-fA-F]/.test(this.peek())) this.syntax();
            this.pos++;
          }
        } else {
          if (!/["\\/bfnrt]/.test(this.peek())) this.syntax();
          this.pos++;
        }
      } else {
        if (this.text.charCodeAt(this.pos) < 32) this.syntax();
        this.pos++;
      }
    }
    this.syntax();
  }

  private digits() {
    if (!/[0-9]/.test(this.peek())) this.syntax();
    do {
      this.pos++;
    } while (/[0-9]/.test(this.peek()));
  }

  private number(): Entry {
    const start = this.pos;
    this.take("-");
    if (!this.take("0")) this.digits();
    let float = this.take(".");
    if (float) this.digits();
    if (this.take("e") || this.take("E")) {
      float = true;
      if (!this.take("-")) this.take("+");
      this.digits();
    }
    this.budget.numeric({ start, end: this.pos });
    const raw = this.text.slice(start, this.pos);
    if (float) return scalar("float", { kind: "float", raw }, start, this.pos);
    return scalar("integer", raw === "-0" ? -0 : integerValue(raw), start, this.pos);
  }

  private value(stack: Container[]): Entry {
    const start = this.pos;
    const c = this.peek();
    if (c === "[" || c === "{") {
      const container = this.budget.container(
        c === "[" ? "array" : "object",
        stack.length + 1,
        this.span(),
      );
      this.pos++;
      container.origin.value = { start, end: this.pos };
      stack.push(container);
      return container;
    }
    this.budget.node(this.span());
    if (c === '"') return scalar("string", this.string(), start, this.pos);
    for (const literal of ["true", "false", "null"]) {
      if (this.text.startsWith(literal, start)) {
        this.pos += literal.length;
        if (literal === "null") return scalar("null", null, start, this.pos);
        return scalar("boolean", literal === "true", start, this.pos);
      }
    }
    return this.number();
  }

  read(): Entry {
    this.space();
    const stack: Container[] = [];
    const root = this.value(stack);
    while (stack.length) {
      const parent = stack[stack.length - 1]!;
      const array = parent.origin.kind === "array";
      this.space();
      const hasEntries = parent.children.size > 0;
      const comma = hasEntries && this.take(",");
      if (comma) this.space();
      if (this.peek() === (array ? "]" : "}")) {
        if (comma && !this.jsonc) this.syntax();
        parent.origin.value!.end = ++this.pos;
        stack.pop();
        continue;
      }
      if (hasEntries && !comma) this.syntax();
      if (array) {
        append(parent, this.value(stack));
        continue;
      }
      const start = this.pos;
      const key = this.string();
      const at = { start, end: this.pos };
      const previous = parent.children.get(key);
      if (previous) fail({ code: "duplicate", at, firstDefinition: previous.origin.key! });
      this.space();
      if (!this.take(":")) this.syntax();
      this.space();
      const entry = this.value(stack);
      entry.origin.key = at;
      attach(parent, key, entry);
    }
    this.space();
    if (this.pos !== this.text.length) this.syntax();
    return root;
  }
}
