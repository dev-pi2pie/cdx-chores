---
title: "Internal parsing API for JSON, JSONC and TOML"
created-date: 2026-12-13
modified-date: 2026-12-14
status: completed
agent: codex
---

## Goal

Design a private Node.js parser for strict JSON, JSONC and the full TOML 1.1.0 grammar. Its first consumer, [unified CLI configuration](research-2026-12-13-unified-cli-configuration.md#validation-scope), needs to reject duplicate definitions, validate commands independently and show users where to fix errors.

Use the [supported Node.js versions](../../package.json) without adding direct or transitive dependencies, including development packages. Keep the runtime independent of Bun and external executables. Serialization, formatting and document editing are outside this API.

The [private API](#internal-api) implements the [settled decisions](#settled-decisions) and [parser limits](#resource-limits). The [implementation record](../plans/jobs/2026-12-13-internal-structured-data-parsing.md) documents the tested revision, conformance results and measurements. CLI integration remains separate.

## What the existing readers preserve

The [PDF profile reader](../../src/cli/markdown-pdf/profile/parse.ts) and [data stack plan reader](../../src/cli/data-stack/plan/io.ts) separate JSON decoding from validation. That separation works here too. Configuration also needs information that disappears during ordinary decoding.

These results come from small inputs passed to Node's `JSON.parse` and the existing [TOML frontmatter reader](../../src/markdown/toml/parse-frontmatter.ts).

| Input | Observed result | What configuration needs |
| --- | --- | --- |
| JSON `{"runs":1,"r\u0075ns":2}` | Even a reviver sees only the second `runs`. | Reject the repeated decoded key and locate both definitions. |
| JSON `1.000000000000000001` | The result rounds to `1` and passes `Number.isSafeInteger`. | Check the original number before accepting a run count. |
| JSON `1e400` and `1e-400` | Node returns `Infinity` and `0` respectively. | Preserve both float tokens until validation. |
| TOML `runs = 3`, `compact = true` and `case = ["A=fast", "B=inherit"]` on separate lines | The reader returns `"3"`, `"true"` and `"A=fast, B=inherit"`. | Preserve the integer, boolean and ordered array. |
| TOML `[rename.batch]` and `["rename.batch"]` in separate documents with a child key | The flattened keys are identical. | Distinguish two path segments from one literal key. |
| TOML `runs = 1` followed by `runs = 2` | The second value replaces the first. | Detect a redefinition before assignment. |

Flattening and [text conversion](../../src/markdown/toml/values.ts) serve [Markdown extraction](../../src/markdown/parse-markdown.ts) and [document rename](../../src/adapters/codex/document-rename/extractors/structured.ts). Leave those consumers, existing JSON readers and the [ESM](../../src/index.ts) and [CommonJS](../../src/index.cjs.ts) exports unchanged.

## Internal API

Decode bytes once, then pass the text and format to a pure parser. Callers with decoded text can use the parser directly. The same position lookup works for successful values and parse failures.

```ts
type Format = "json" | "jsonc" | "toml";
type Path = readonly (string | number)[];
type Span = { start: number; end: number };
type Position = { line: number; column: number };
type DecodeResult =
  | { ok: true; text: string }
  | { ok: false; code: "invalid-utf8" | "unsupported-encoding" | "repeated-bom" };
type ParsedFloat = { kind: "float"; raw: string };
type ParsedTemporal = {
  kind: "offset-date-time" | "local-date-time" | "local-date" | "local-time";
  raw: string;
};
type ValueKind =
  | "object" | "array" | "string" | "boolean" | "null" | "integer"
  | ParsedFloat["kind"] | ParsedTemporal["kind"];
type Origin = { kind: ValueKind; key?: Span; value?: Span };
type ParserLimits = { depth: number; numericTokenLength: number; nodes: number };
type Diagnostic =
  | { code: "syntax"; at: Span }
  | { code: "duplicate" | "definition-conflict"; at: Span; firstDefinition: Span }
  | { code: "limit"; at: Span; limit: keyof ParserLimits; maximum: number };
type Result =
  | { ok: true; value: unknown; origin(path: Path): Origin | undefined }
  | { ok: false; diagnostic: Diagnostic };

declare function decodeStructuredData(bytes: Uint8Array): DecodeResult;
declare function parseStructuredData(text: string, format: Format, limits?: ParserLimits): Result;
declare function createPositionLookup(text: string): (offset: number) => Position;
```

- **Values.** Use records with a null prototype and own-key lookup. Treat `__proto__` and `constructor` as ordinary input keys. Preserve case, array order and repeated elements. Use `origin(path)?.kind` to distinguish tagged scalars from user objects that happen to contain `kind` and `raw`.
- **Locations.** Use `[]` for the root, `["rename", "batch"]` for a nested table and `["codex-bench", "case", 1]` for the second case. A missing path returns `undefined`. Build the lookup from the exact parser input. It maps key, value and error offsets through the end of the text to one-based positions.
- **Failure.** Decoding failures return only a code, with no fabricated text position. A parse failure returns the first fatal error and no partial value. Map `at.start` and, for [definition errors](#definition-diagnostics), `firstDefinition.start` through the same lookup. Keep source excerpts, raw exception messages and file paths out of diagnostics.

The [implementation plans divide ownership](../plans/plan-2026-12-13-internal-structured-data-parsing.md#implementation-order-and-ownership) at the byte and text interfaces. The CLI loader discovers and reads the file, then calls the shared UTF-8 decoder. The parser accepts decoded text and provides values, spans and position lookup. The CLI validates and [normalizes](research-2026-12-13-unified-cli-configuration.md#value-normalization-policy) preferences, resolves precedence and uses the lookup to display diagnostics with aliased paths.

## Settled decisions

### Decoding and source locations

For all three formats, the CLI loader counts the original bytes against the file limit. The shared decoder rejects UTF-16 and UTF-32 signatures as `unsupported-encoding`. Decode with `new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })` to expose any leading mark and report malformed input as `invalid-utf8`.[^decoder] Remove one optional UTF-8 byte order mark (BOM) at byte zero and reject a second leading mark as `repeated-bom`.[^bom] Preserve U+FEFF inside strings and keep the original line endings.

Spans use zero-based UTF-16 offsets with an exclusive end in that text. The first character after a BOM starts at offset zero, line 1, column 1. Doctor counts columns in UTF-16 code units and treats LF, CRLF and lone CR as one line break each. The scanner uses the same positions while applying each format's grammar.

| Format | Lone CR outside strings |
| --- | --- |
| JSON | Accept as whitespace. |
| JSONC | Accept as whitespace and end a `//` comment.[^jsonc] |
| TOML | Report a syntax error at the CR. Only LF and CRLF are valid line endings.[^toml] |

### Strict JSON and JSONC

Use one structural scanner with explicit format rules. JSON permits any value at the root. RFC 8259 recommends unique object names.[^json] Configuration requires them. Compare decoded names within each object while reading members. The same key may appear in sibling objects. Whole-document `JSON.parse` loses the earlier definition before its reviver runs.[^ecma] A scanner can still delegate decoding of individual quoted tokens to `JSON.parse`.

JSONC accepts `//` and `/* … */` comments wherever whitespace is legal. Enable one trailing comma after the last member or element of a nonempty container, an option in the JSONC draft.[^jsonc] Strict JSON rejects both extensions. Preserve original offsets and token boundaries. For example, `"https://example.org"` stays intact and `1/*note*/2` remains invalid. Removing comments with a regular expression could corrupt either input.

### Full TOML 1.1.0

Support the complete TOML 1.1.0 grammar.[^toml] Both `interactive = { codex-speed = "fast" }` and an `[interactive]` table with `codex-speed = "fast"` must produce the same nested values. A valid date assigned to `runs` must reach the benchmark validator. Rejecting either construct during parsing would block unrelated commands.

Cover all string forms, comments, numeric and temporal types, mixed and nested arrays, inline tables and arrays of tables. Changes since 1.0.0 include `\e` and `\xHH` escapes, optional seconds in times and multiline inline tables with a trailing comma.[^toml10] The grammar version belongs in the documentation. Configuration files stay versionless.

Track definitions by decoded key segments. For example, `[a.b]` may introduce an implicit `a` that a later `[a]` can define. An assignment `a.b = 1` already defines `a` and prevents that later header. Reject additions to a closed inline table. Attach child tables to the most recently defined element of the matching array of tables.

### Definition diagnostics

Give `definition-conflict` priority when a header reopens a closed inline table, a key extends one, a table becomes an array of tables or a scalar is used as a table. Otherwise, a repeated assignment to the same decoded key or a second definition of an ordinary table yields `duplicate`. Both errors block the file. Repeated `[[a]]` headers append elements to the same array and are valid.[^tables]

For both errors, `at` covers the offending key segment and `firstDefinition` covers the earlier segment that established the conflicting definition. Include quotes on quoted keys and exclude dots and header brackets. For an implicit parent, record the segment that first introduced that parent, such as `b` for `a.b` in `[a.b.c]`. If a later header legally defines that parent, use the explicit header's segment for subsequent duplicate declarations.

| Successive TOML lines | Result |
| --- | --- |
| `[a.b]` then `[[a]]` | `definition-conflict` at line 2, column 3. The first `a` is at line 1, column 2. |
| `a = {}` then `[a]` | `definition-conflict` at line 2, column 2. The inline table starts with the key at line 1, column 1. |
| `[a.b]` then `[a]` then `[a]` | `duplicate` at line 3, column 2. The explicit definition is at line 2, column 2. |

### Strict integer tokens

Classify numbers from the original token before converting them. JSON defines a single number type with optional fraction and exponent parts.[^numbers] For JSON and JSONC, the internal API assigns `integer` only when both parts are absent. TOML uses its native integer and float grammar. Keep each numeric span and preserve integers outside JavaScript's safe range exactly as `bigint`.

The [benchmark validator](research-2026-12-13-unified-cli-configuration.md#benchmark-workload-counts) requires `kind === "integer"` and a value from `1` through `Number.MAX_SAFE_INTEGER`. The [existing CLI flag](../../src/cli/commands/codex-bench.ts) keeps its decimal-digits-only syntax. Check the combined workload separately after resolving overrides.

| File value for `runs` | Parser result | Benchmark validation |
| --- | --- | --- |
| `3` | Integer | Accept |
| `+3`, `0x03`, `0o3`, `0b11` or `1_000` in TOML | Native integer | Accept |
| `3.0`, `3e0` or `1.000000000000000001` | Float, even if conversion yields a whole number | Reject |
| `"3"` | String | Reject |
| `0`, `-1` or `9007199254740993` | Exact integer | Reject as out of range |

These are individual examples. A spelling such as `0x03` is a syntax error in JSON and JSONC.

### Floats and temporal values

Validate each token against its format before storing the exact source spelling in `raw`. Each tagged value counts as one scalar. The tag and raw text are internal metadata, never configuration paths or Doctor output.

- **Floats.** Return `ParsedFloat` for valid fractional and exponent forms, including `1e400` and `1e-400`, without converting them to JavaScript numbers. Preserve TOML signed zero and its `inf` and `nan` forms. Bare `Infinity` and `NaN` remain invalid JSON and JSONC.
- **TOML dates and times.** Return `ParsedTemporal` with the matching kind. Check calendar and time validity. Preserve the original offset, omitted seconds and all fractional digits, including in `1979-05-27T07:32:00.123456789-07:00`. Leave local values without a time zone. Consumers can convert validated values when needed.[^time]

## Resource limits

The parser applies three inclusive per-document defaults when `limits` is omitted. The recommended file size applies to the future CLI loader. These limits leave the benchmark workload rules unchanged.

| Resource | Maximum | Enforcement |
| --- | ---: | --- |
| Configuration file | 1 MiB (1,048,576 bytes) recommended | The loader should read at most one byte beyond the limit to detect overflow before decoding. Count all bytes, including the BOM and comments. |
| Container depth | 32 levels | The parser counts the root object, table or array as level 1. Count nested containers, including implicit tables created by dotted keys. |
| Numeric token | 256 characters | Count signs, prefixes, separators and exponents before converting an integer or copying a float token. |
| Parsed values and containers | 65,536 nodes | Count the root and each scalar or container once, including implicit tables and array elements. Exclude key names, comments and repeated references to existing tables. |

The [measurements](../plans/jobs/2026-12-13-internal-structured-data-parsing.md#resource-measurements) support these defaults. A 10,000-case JSON document occupied 248,950 bytes. Ordinary settings require only a few container levels and short numbers. Limiting nodes independently of bytes bounds the cost of many small objects. The depth and numeric limits stop excessive nesting and integer conversion work.

A 1 MiB input with 65,536 nodes and dense line breaks reached 134.5 MiB of peak process memory after parsing and 152.8 MiB after indexing positions in the compatibility runs. Build the position lookup once per file when a diagnostic needs it. The CLI plan owns bounded reads and integrated startup measurements.

## How parsing affects Doctor

The following behavior belongs to the [CLI plan](../plans/plan-2026-12-13-unified-cli-configuration.md). The parser supplies typed values and source spans.

| Input | Parser or loader result | Configuration consequence |
| --- | --- | --- |
| Duplicate `runs` or incompatible table definitions | Fail with both locations. | Block every consumer of that file. |
| Any resource limit exceeded | Identify the limit, maximum and location where available. | Block the file and suggest how to reduce it. |
| `rename = []` at the root | Preserve an empty array. | Block only configurable descendants of `rename` and their aliases. |
| `runs = 1e400` or `runs = 1979-05-27` in `[codex-bench]` | Preserve the float or local date and its span. | Mark only `codex-bench` invalid. |
| `case` and `codex-model` in one benchmark table | Preserve both keys and locations. | Report [one comparison conflict](research-2026-12-13-unified-cli-configuration.md#diagnose-a-conflict-once) and keep unrelated sections usable. |

A file failure never triggers fallback to a lower-priority candidate. Doctor can still inspect other selected sources. Keep `--no-config` available for recovery.

## Verification criteria

### Structured parsing

Follow the [fixture refresh procedure](../../test/structured-data/fixtures/README.md#refresh-an-inventory) to compare upstream paths and bytes before updating the [inventory checksums](../plans/jobs/2026-12-14-structured-data-fixture-integrity.md).

- **TOML conformance.** The pinned TOML 1.1.0 manifest lists 214 valid documents with typed JSON expectations and 467 invalid documents.[^manifest] Accept every valid document. Reject malformed UTF-8 in the decoder and invalid TOML in the parser. Run these checks with enough capacity to prevent resource limits from masking errors.
- **Fixture comparisons.** Compare types and semantic values with the fixture expectations. Normalize only in the test harness. For example, `+inf` and `-nan` match the expected `inf` and `nan`.[^special] Separately assert that `raw` matches each original token exactly, including its sign.
- **JSON and JSONC.** Compare JSONTestSuite expectations with actual outcomes.[^suite] Distinguish decoding, grammar, duplicate and limit failures. A depth limit can stop scanning before a grammar error becomes observable. Use a smaller malformed case to verify that error separately. Test JSONC comments, trailing commas, missing values and unterminated comments.
- **Definition locations.** Check both spans in the [TOML examples](#definition-diagnostics), escaped JSON duplicates, quoted dots, sealed inline tables and legal array appends. Verify that the shared lookup maps each span to the original key segment.
- **Scalar values.** Check safe integer boundaries, rounded fractions, extreme exponents, signed zero and TOML special floats. Verify that a user object with `kind` and `raw` remains an object.
- **Dates and times.** Exercise all four temporal kinds, omitted seconds, invalid dates and fractional digits beyond the suite's millisecond checks.[^precision] Accept the RFC 3339 leap second `1990-12-31T23:59:60Z` and its equivalent `1990-12-31T15:59:60-08:00`.[^leap] Preserve both spellings in `raw`. Reject a seconds field of `61`.
- **Decoding and positions.** Test absent, single and repeated leading BOMs, embedded U+FEFF and invalid bytes. Check LF, CRLF, lone CR and non-BMP characters. In JSONC, `// note` followed by a lone CR and `{}` must place the object at line 2, column 1.
- **Resource measurements.** Measure decoding and parsing time and peak memory on realistic inputs, deep nesting, long dotted paths, large numbers and repeated prefixes. Test each parser limit just below, at and above its maximum. Record the chosen defaults and recommend a byte cap for file loading.
- **Compatibility.** Run parser fixtures on supported Node.js versions. Compare values and repeated cases across formats. Confirm unchanged Markdown and rename behavior, package exports, dependency graph and lockfile.

### Unified CLI integration

The [CLI plan](../plans/plan-2026-12-13-unified-cli-configuration.md#phase-2-file-discovery-and-parsing) owns bounded file reads, byte-limit tests including BOM bytes, [validation scope](research-2026-12-13-unified-cli-configuration.md#validation-scope) and startup measurements. Compare [Doctor’s rendered locations](../plans/plan-2026-12-13-unified-cli-configuration.md#phase-5-doctor-configuration-inspection) with the shared lookup in text and JSON. Verify that failures disclose no raw values, private paths or terminal controls.

## Related Plans

- [Internal structured data parsing](../plans/plan-2026-12-13-internal-structured-data-parsing.md) covers the private API, format conformance and resource measurements. The [implementation record](../plans/jobs/2026-12-13-internal-structured-data-parsing.md) tracks verification and reviews.
- [Unified CLI configuration and Doctor inspection](../plans/plan-2026-12-13-unified-cli-configuration.md) uses the parser’s value types and source locations to validate settings and report errors.

## References

[^bom]: [RFC 8259, UTF-8 and byte order marks](https://www.rfc-editor.org/rfc/rfc8259.html#section-8.1)
[^decoder]: [Node.js, TextDecoder and ignoreBOM](https://nodejs.org/api/util.html#textdecoderignorebom)
[^json]: [RFC 8259, objects](https://www.rfc-editor.org/rfc/rfc8259.html#section-4)
[^numbers]: [RFC 8259, numbers](https://www.rfc-editor.org/rfc/rfc8259.html#section-6)
[^ecma]: [ECMAScript, JSON.parse](https://tc39.es/ecma262/multipage/structured-data.html#sec-json.parse)
[^jsonc]: [JSONC draft specification](https://jsonc.org/)
[^toml]: [TOML v1.1.0](https://toml.io/en/v1.1.0)
[^toml10]: [TOML v1.0.0](https://toml.io/en/v1.0.0)
[^tables]: [TOML v1.1.0, arrays of tables and conflicting definitions](https://toml.io/en/v1.1.0#array-of-tables)
[^time]: [TOML v1.1.0, offset and local dates and times](https://toml.io/en/v1.1.0#offset-date-time)
[^manifest]: [TOML 1.1.0 fixture manifest in toml-test v2.2.0](https://raw.githubusercontent.com/toml-lang/toml-test/v2.2.0/tests/files-toml-1.1.0)
[^special]: [Special float inputs](https://raw.githubusercontent.com/toml-lang/toml-test/v2.2.0/tests/valid/float/inf-and-nan.toml) and [expected values](https://raw.githubusercontent.com/toml-lang/toml-test/v2.2.0/tests/valid/float/inf-and-nan.json) in toml-test v2.2.0
[^precision]: [toml-test v2.2.0, precision coverage](https://raw.githubusercontent.com/toml-lang/toml-test/v2.2.0/README.md)
[^leap]: [RFC 3339, leap-second examples](https://www.rfc-editor.org/rfc/rfc3339.html#section-5.8) and [invalid seconds fixture](https://raw.githubusercontent.com/toml-lang/toml-test/v2.2.0/tests/invalid/datetime/second-over.toml)
[^suite]: [JSONTestSuite](https://github.com/nst/JSONTestSuite)
