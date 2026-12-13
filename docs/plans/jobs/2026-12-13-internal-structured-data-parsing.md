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
