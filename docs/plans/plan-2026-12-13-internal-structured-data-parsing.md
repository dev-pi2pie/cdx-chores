---
title: "Internal structured data parsing"
created-date: 2026-12-13
status: completed
agent: codex
---

## Outcome and scope

Build a private Node.js API that parses strict JSON, JSONC and full TOML 1.1.0. Callers receive typed values with source locations or one diagnostic with no partial document. Add no direct, transitive or development dependencies. Keep the existing Markdown, document rename and JSON readers and the public package exports unchanged.

## Related Research

- [Internal parsing API for JSON, JSONC and TOML](../researches/research-2026-12-13-internal-structured-data-parsing.md) defines the grammar, [diagnostic rules](../researches/research-2026-12-13-internal-structured-data-parsing.md#definition-diagnostics) and [verification criteria](../researches/research-2026-12-13-internal-structured-data-parsing.md#verification-criteria).
- [Unified CLI configuration](../researches/research-2026-12-13-unified-cli-configuration.md#validation-scope) explains why the first consumer needs to distinguish malformed files from valid values of the wrong type.

## Implementation order and ownership

The [parser handoff](jobs/2026-12-13-internal-structured-data-parsing.md#cli-handoff) identifies the verified revision, private API and limits for the [unified CLI plan](plan-2026-12-13-unified-cli-configuration.md). That plan remains in draft until its implementation begins.

| Responsibility | Structured parsing | Unified CLI configuration |
| --- | --- | --- |
| Input | Decode bytes in memory, handle the BOM and reject malformed UTF-8. | Discover and select files, enforce bounded reads and pass bytes to the decoder once. |
| Formats | Parse text, preserve types and spans, and verify grammar against pinned fixtures. | Choose the format from the selected filename and pass decoded text to the parser. |
| Values | Distinguish integer tokens, floats and dates. Allow scalar and container roots in JSON. | Validate root and section shapes, option types and ranges. Normalize preferences and resolve overrides. |
| Errors | Detect duplicate and incompatible definitions. Locate both spans and map offsets to display positions. | Decide which commands are blocked. Render safe diagnostics with aliased paths in the CLI and Doctor. |
| Limits | Measure parser costs, enforce depth, node and numeric limits, and recommend a byte cap. | Adopt and enforce the file cap, including BOM bytes. Measure startup and bundle impact after integration. |

## Verification and job record

Use the [implementation record](jobs/2026-12-13-internal-structured-data-parsing.md) for all seven phases.

For each phase, run focused tests and the [affected managed suites](../guides/testing.md#focused-local-testing). Commit verified changes in meaningful groups. Record the tested revision, checks, results, decisions and exact reviewed `base..tip` range using eight-character commit IDs. Assess findings, fix confirmed issues, rerun affected checks and review the widened range before checking off the work. Identify later evidence-only updates separately.

## Phase 1. Internal API, decoding and shared infrastructure

- [x] Establish the [private contract](../researches/research-2026-12-13-internal-structured-data-parsing.md#internal-api) under `src/structured-data/`. Separate format readers from shared path lookup, diagnostics and resource accounting. Keep file discovery, I/O and command knowledge outside `parseStructuredData`.
- [x] Provide the shared decoder and position lookup. Verify [safe decoding failures](../researches/research-2026-12-13-internal-structured-data-parsing.md#decoding-and-source-locations) without fabricated positions. Check successful value and error spans against one-based positions after a BOM, CRLF, lone CR and non-BMP characters, including the end of input.
- [x] Test null-prototype records, literal dots, array indices and missing paths. Return safe diagnostics without raw excerpts or paths. Check depth, node and numeric token limits before expensive work, using small injected limits for boundary tests.
- [x] Establish [test ownership](../guides/testing.md#add-or-move-tests) under `test/structured-data/`. Pin the TOML and JSON fixture revisions and verify redistribution terms before copying test data into `fixtures/`. Retain attribution and a checksum inventory, protect original bytes from formatting and line-ending changes, and run tests offline without external parsers.

## Phase 2. Strict JSON and JSONC

- [x] Use one structural reader with [explicit format rules](../researches/research-2026-12-13-internal-structured-data-parsing.md#strict-json-and-jsonc). Accept any valid root value, consume the entire document and reject malformed strings, numbers and separators.
- [x] Detect duplicate decoded names within each object before assignment. Test escaped equivalents, identical names in sibling objects, repeated array values and both key spans.
- [x] Preserve exact integers and tagged floats. Exercise unsafe integers, rounded fractions and extreme exponents. Keep objects containing `kind` and `raw` distinguishable from tagged values.
- [x] Run paired inputs through both modes. Only JSONC accepts comments and a single trailing comma in a nonempty container. Check comment markers inside strings, lone CR after `//`, unterminated comments and tokens split by comments.

## Phase 3. TOML keys, strings and scalar values

- [x] Decode bare, quoted and dotted keys into distinct segments. Cover all four string forms, multiline continuations, escaped Unicode, TOML 1.1 escapes and invalid control characters.
- [x] Verify [native integer forms](../researches/research-2026-12-13-internal-structured-data-parsing.md#strict-integer-tokens), signs, bases and separators. Preserve large integers exactly and [float spellings](../researches/research-2026-12-13-internal-structured-data-parsing.md#floats-and-temporal-values) including signed zero, infinities and NaNs. Reject malformed tokens.
- [x] Validate all four temporal kinds without applying the host time zone. Check omitted seconds, original offsets, fractional precision, valid leap seconds and impossible dates and times against focused fixtures.

## Phase 4. TOML arrays and inline tables

- [x] Parse empty, mixed, nested and multiline arrays. Preserve order, repeated values and element spans. Check comment placement, trailing commas, missing elements and mismatched delimiters.
- [x] Support TOML 1.1 inline tables, including multiline entries, dotted keys and trailing commas. Reject duplicate or incompatible definitions within a table and retain its closed state for later document checks.
- [x] Test arrays inside inline tables and inline tables inside arrays. Verify indexed origins and charge each container and element once against the shared limits.

## Phase 5. TOML documents, tables and definition conflicts

- [x] Assemble complete TOML documents. Track explicit tables, implicit parents and tables established by dotted assignments. Permit a later header for an implicit parent and reject an illegal redefinition.
- [x] Append arrays of tables in source order and attach each child to the latest matching element. Test nested arrays of tables, missing parents and attempts to append to a static array.
- [x] Verify both locations and diagnostic priority for the [definition examples](../researches/research-2026-12-13-internal-structured-data-parsing.md#definition-diagnostics). Include reopening a closed inline table and promoting an implicit parent before a duplicate header. Return no partial data on failure.
- [x] Route all three formats through the same private entry point. Verify equivalent standard and inline tables, distinct quoted paths and resource accounting for implicit parents and repeated headers.

## Phase 6. Format conformance and cross-format verification

- [x] Reconcile the fixture inventory with the pinned TOML 1.1.0 manifest. Accept all 214 valid documents and reject all 467 invalid documents at the correct decoding or grammar boundary. Fail on missing cases. Run with sufficient capacity to prevent limits from masking grammar errors.
- [x] Compare types and semantic values with the expected fixture data. Normalize only in test comparisons. Separately assert exact source spellings for signed special floats, offsets and fractional seconds beyond milliseconds.
- [x] Compare each JSONTestSuite case with its expected acceptance, rejection or implementation-defined behavior. Record decoding, syntax, duplicate and limit failures separately. Pair over-depth malformed inputs with smaller syntax checks. Explain policy differences, run JSONC cases separately and resolve unexpected outcomes.
- [x] Compare [equivalent configuration examples](../researches/research-2026-12-13-unified-cli-configuration.md#keep-helper-and-benchmark-settings-independent) across formats. Verify typed values, ordered repeated cases and each document's own locations. Confirm that a float or date assigned to `runs` parses successfully while a duplicate key fails the file.
- [x] Run the same decoder and parser cases on the [Node.js compatibility matrix](../guides/testing.md#platform-requirements-and-verification-coverage) using a test-only build of the private entry point. Cover the current minimum versions 22.23.5, 24.15.0 and 26.0.0. Record exact versions and outcomes separately from Bun tests. Keep the test entry point out of the [published build](../../tsdown.config.ts).

## Phase 7. Resource limits, compatibility and completion

- [x] Use the [manual resource spike](../../scripts/spikes/structured-data-limits.mjs) for peak workloads. Measure decoding, parsing, position lookup and peak memory in fresh Node.js processes. Record sizes, versions, repetitions and baseline costs for typical settings, large lists, deep paths, repeated prefixes and long numbers.
- [x] Keep small injected limits in routine tests. In the spike, call `parseStructuredData` without `limits` just below, at and above each [parser maximum](../researches/research-2026-12-13-internal-structured-data-parsing.md#resource-limits). Verify exact values and spans on success and the offending limit and span on failure.
- [x] Measure BOM-inclusive inputs around 1 MiB and a dense input at both the byte and node limits. Record the [loader recommendation](jobs/2026-12-13-internal-structured-data-parsing.md#cli-handoff). Verify automatic cleanup on success, failure and cancellation. Confirm that `--keep-results` retains only the summary.
- [x] Rebuild the private entry point and run the [conformance checks](../../test/structured-data/fixtures/README.md#run-the-compatibility-checks) and [opt-in spike](../guides/testing.md#structured-data-resource-checks) separately on each supported Node.js line. Record the final revision, versions and results.
- [x] Run [source and build checks](../guides/testing.md#source-checks-and-built-package-verification) and the [managed regression suites](../guides/testing.md#choose-a-suite). Confirm unchanged [Markdown frontmatter](../../test/markdown-frontmatter/actions/frontmatter-to-json.app.test.ts) and [document rename](../../test/rename/actions/batch-codex-docs.app.test.ts) results. Check the built CLI and both package entry points under Node.js.
- [x] Compare the package exports, dependencies, lockfile and published file list with the baseline. Confirm that fixtures and test helpers stay out of the package. Reconcile the [test catalog](../references/test-suite-case-matrices.md#current-catalog) and [path correspondence](../references/test-catalog-path-correspondence.md) with actual ownership.
- [x] Review the full implementation range and reconcile the record, checklists and research with the verified API and limits. Close the parsing plan, research and job under the [documentation policy](../../DOCUMENTATION_POLICY.md) once the [parser responsibilities](#implementation-order-and-ownership) are verified. Leave the CLI plan in draft until its own implementation begins.
