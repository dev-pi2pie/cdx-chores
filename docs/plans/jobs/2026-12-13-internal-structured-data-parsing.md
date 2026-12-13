---
title: "Internal structured data parsing implementation"
created-date: 2026-12-13
status: in-progress
agent: codex
---

## Scope

Track all seven phases of the [implementation plan](../plan-2026-12-13-internal-structured-data-parsing.md) against the [parsing research](../../researches/research-2026-12-13-internal-structured-data-parsing.md). The baseline is `63e4b59f`. CLI integration has a [separate plan](../plan-2026-12-13-unified-cli-configuration.md).

## Baseline

Baseline checks passed for lint, formatting, 2,762 unit cases and 2,830 application cases. The default `bunx tsc --noEmit` reported six errors in two ignored playground scripts. Checking repository files with the same compiler options passed.

## Recurring checks

Each verified tip below passed focused unit tests with the unit isolation preload, `bun run test:unit`, lint, formatting, repository-only type checking, the package build and a separate private Node.js smoke test. The default TypeScript diagnostics stayed at baseline. Checks used Bun 1.4.5 and Node.js 26.15.0. Package dependencies, lockfile, public entry points and build configuration stayed unchanged. Each range ends at the tested code commit. Subsequent checklist and record commits contain evidence only.

## Phase 1. Internal API, decoding and shared infrastructure

Established the private types, byte decoder, position lookup, origin tree and provisional budgets. Pinned the [fixture inventories](../../../test/structured-data/fixtures/README.md) and compared 318 JSON and 895 TOML input and expectation files with the upstream bytes.

Verified `3d1e53fc` with 8 focused and 2,770 managed unit cases. The Node.js check exercised BOM removal, malformed bytes and UTF-16 positions.

Review of `63e4b59f..55245a0b` identified that array positions and object keys could diverge from their origins. Deriving append indices and requiring string member keys fixed both cases. Re-review of `63e4b59f..3d1e53fc` found no outstanding issues.

## Phase 2. Strict JSON and JSONC

Implemented one iterative JSON and JSONC reader with decoded-key checks, exact integers, tagged floats and source spans. Comments and trailing commas are enabled only in JSONC.

Verified `218c4068` with 15 focused and 2,777 managed unit cases. The Node.js check covered exact numbers, duplicates and format differences. A preliminary pass over all 318 JSON inputs found two intentional duplicate-key rejections among upstream acceptance cases. Formal conformance reporting remains in Phase 6.

Review of `3aa970aa..218c4068` found no actionable issues.

## Phase 3. TOML keys, strings and scalar values

Implemented TOML keys, four string forms, exact integers, tagged floats and temporal values. Offset leap seconds use the UTC insertion dates listed by IANA. Refresh the list when a new insertion is announced.

Verified `08640a2b` with 20 focused and 2,782 managed unit cases. The Node.js check covered dotted keys, escapes, Unicode, numeric precision and an offset leap second.

Review of `6434e503..6ac80e1b` found that direct string input could admit lone surrogates in quoted keys and values. The reader now checks raw Unicode scalars. Re-review of `6434e503..08640a2b` found no outstanding issues.

## Phase 4. TOML arrays and inline tables

Added an iterative reader for mixed arrays and multiline inline tables. Dotted assignments reuse their parents and reject attempts to extend closed values.

Verified `2053727c` with 26 focused and 2,788 managed unit cases. Tests exercised 12,000 nested arrays with raised limits and smaller depth and node boundaries. The Node.js check covered nested values and conflicts.

Review of `3296380e..701e2260` identified missing coverage for where a value ends. Tests now check the cursor and span before comments and line breaks. Re-review of `3296380e..2053727c` found no outstanding issues.

## Phase 5. TOML documents, tables and definition conflicts

Connected JSON, JSONC and TOML through [the private entry point](../../../src/structured-data/index.ts). TOML documents track implicit parents, dotted assignments, explicit headers and the current element of each array of tables. Conflict diagnostics retain both key spans.

Verified `332f5ff2` with 33 focused, 2,795 managed unit and 2,830 managed application cases. A preliminary Node.js 26.15.0 run accepted 214 valid TOML files and rejected 467 invalid files. The 318 JSON inputs showed the same two intentional duplicate rejections. Two deeply nested invalid JSON inputs reached the depth limit. Phase 6 covers semantic comparisons, syntax checks for the depth cases and the supported Node.js matrix.

Review of `399fdede..332f5ff2` and cumulative review of `63e4b59f..332f5ff2` found no actionable issues. The limits remain provisional until Phase 7. The CLI plan remains in draft.

## Phase 6. Format conformance and cross-format verification

Verified all 895 pinned TOML paths against the upstream manifest. The [shared checks](../../../test/structured-data/fixtures/README.md#run-the-compatibility-checks) compare typed values and independently check raw tokens, JSONC extensions and per-format locations for equivalent settings and ordered cases.

Verified `e78a0a7d` with 38 focused and 2,800 managed unit cases on Bun 1.4.5. The same test-only bundle passed separately on Node.js 22.23.5, 24.15.0 and 26.0.0. All four runs produced the following results.

| Corpus | Accepted | Decoding | Syntax or definition | Depth |
| --- | ---: | ---: | ---: | ---: |
| TOML 1.1 valid | 214 typed matches | 0 | 0 | 0 |
| TOML 1.1 invalid | 0 | 11 | 456 | 0 |
| JSON required acceptance | 93 | 0 | 2 duplicates | 0 |
| JSON required rejection | 0 | 12 | 174 syntax | 2 |
| JSON implementation-defined | 22 | 13 | 0 | 0 |

JSON rejects both upstream duplicate-key examples to preserve the first definition. The grammar checks allow up to 512 levels so the valid 500-level input passes. Shorter versions of both over-depth malformed inputs fail on syntax.

Review of `b21b1528..e18358a9` identified gaps in JSONC value checks and signed float spans. Independent assertions now catch truncated URLs, reordered elements and dropped plus signs. Re-review of `b21b1528..e78a0a7d` found no outstanding issues.
