---
title: "Simplify structured data fixture integrity checks"
created-date: 2026-12-14
status: completed
agent: codex
---

## Design decision

The [inventory checksums](../../../test/structured-data/fixtures.ts) cover paths, encoded contents and row order for both JSON and TOML. Each row also carries a checksum of the original bytes. The [TOML conformance check](../../../test/structured-data/conformance/toml.ts) no longer hashes the filenames separately.

When [refreshing an inventory](../../../test/structured-data/fixtures/README.md#refresh-an-inventory), compare the complete path list and decoded bytes with the pinned upstream selection before updating the checksum. After that update, a replacement fixture with the same expected outcome could pass routine tests even if it came from outside the selection.

## Verification

- Both inventories and their license files were unchanged from `6b533531`. The 895 TOML paths reproduced the previous filename checksum before removal.
- Tests on temporary copies of both inventories rejected changed, missing and reordered rows. The row checks identified corrupt payloads. A duplicate TOML path failed the uniqueness check even after updating the temporary inventory checksum.
- Node.js 22.24.0, 24.24.0 and 26.15.0 passed the [compatibility checks](../../../test/structured-data/run-conformance.ts) with 318 JSON inputs, 214 valid TOML documents, 11 decoding failures and 456 grammar failures. All 214 typed expectations, JSONC checks and cross-format examples passed.
- All 38 focused tests and 2,842 unit tests passed. Lint, formatting and type checking of 1,552 tracked TypeScript files passed. The unrestricted type check reported five existing errors in an ignored playground script.

## Review

Review of the working tree against `6b533531` identified missing links to the JSON and TOML outcome totals. The refresh instructions now link both checks. Re-review found no remaining actionable issues.
