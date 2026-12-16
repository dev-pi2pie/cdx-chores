export type Format = "json" | "jsonc" | "toml";
export type Path = readonly (string | number)[];
export type Span = { start: number; end: number };
export type Position = { line: number; column: number };
export type DecodeResult =
  | { ok: true; text: string }
  | { ok: false; code: "invalid-utf8" | "unsupported-encoding" | "repeated-bom" };
export type ParsedFloat = { kind: "float"; raw: string };
export type ParsedTemporal = {
  kind: "offset-date-time" | "local-date-time" | "local-date" | "local-time";
  raw: string;
};
export type ValueKind =
  | "object"
  | "array"
  | "string"
  | "boolean"
  | "null"
  | "integer"
  | ParsedFloat["kind"]
  | ParsedTemporal["kind"];
export type Origin = { kind: ValueKind; key?: Span; value?: Span };
export type ParserLimits = { depth: number; numericTokenLength: number; nodes: number };
export type Diagnostic =
  | { code: "syntax"; at: Span }
  | { code: "duplicate" | "definition-conflict"; at: Span; firstDefinition: Span }
  | { code: "limit"; at: Span; limit: keyof ParserLimits; maximum: number };
export type Result =
  | { ok: true; value: unknown; origin(path: Path): Origin | undefined }
  | { ok: false; diagnostic: Diagnostic };
