import { parseJson } from "./json";
import { parseToml } from "./toml/reader";
import type { Format, ParserLimits, Result } from "./types";

export type {
  Format,
  Diagnostic,
  Span,
  ParserLimits,
  DecodeResult,
  Position,
  ParsedFloat,
  ParsedTemporal,
  Result,
  Origin,
  Path,
  ValueKind,
} from "./types";
export { decodeStructuredData, createPositionLookup } from "./source";

export function parseStructuredData(text: string, format: Format, limits?: ParserLimits): Result {
  return format === "toml" ? parseToml(text, limits) : parseJson(text, format, limits);
}
