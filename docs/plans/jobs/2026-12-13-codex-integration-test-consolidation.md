---
title: "Codex integration test isolation and coverage consolidation"
created-date: 2026-12-13
status: completed
agent: codex
---

## Scope

This independent maintenance task started at `31d1ae3a`. Keep installed Codex checks for protocol compatibility, discovery and persisted sessions. Use [isolated synthetic executables](../../guides/testing.md#codex-test-isolation) for deterministic failures. Production behavior and the [unified configuration plan](../plan-2026-12-13-unified-cli-configuration.md) are unchanged.

## Checklist

- [x] Inventory the six installed-suite files and identify assertions that require Codex.
- [x] Move synthetic retention and invalid-input checks to the application suite.
- [x] Consolidate benchmark requests while preserving tier, prompt, rotation and rollout checks.
- [x] Verify isolation, managed suites, cleanup and [coverage ownership](../../references/test-suite-case-matrices.md#codex-benchmark).
- [x] Review the implementation range and resolve findings before handoff.

## Coverage changes

- `18f356a7` moved six [SDK outcome cases and eleven POSIX worker cases](../../../test/codex-benchmark/sdk-retention.app.test.ts) to the application suite. The [installed SDK checks](../../../test/codex-benchmark/sdk-retention.codex.test.ts) retain one-shot deletion and final release of a reused thread.
- `77d9368a` moved [14 invalid inputs](../../../test/codex-benchmark/benchmark-validation.app.test.ts) into one application test. Each rejection must leave the synthetic executable unused and its Codex home empty.
- `dca4ab14` bound [installed probes](../../../test/codex-benchmark/fixtures/speed-provider.ts) to the repository CLI, temporary homes and a loopback provider with fixed replies. The [discovery checks](../../../test/codex-info/live-protocol.codex.test.ts) request metadata only.

The [benchmark CLI file](../../../test/codex-benchmark/benchmark-cli.codex.test.ts) now expects 18 loopback requests, down from 32. Inherited tiers use four requests, a non-default model with two speeds uses eight and three ordered pairs use six. The matrix and pairs cover explicit tier overrides. The [synthetic runner](../../../test/codex-benchmark/benchmark-runner.app.test.ts) retains multi-model rotation. Both the [SDK](../../../test/codex-benchmark/speed-wiring.codex.test.ts) and [app-server](../../../test/codex-benchmark/app-server-speed-wiring.codex.test.ts) still check all five tier selections.

## Review

Review of `31d1ae3a..dca4ab14` found gaps in focused cancellation, explicit model selection and detached group cleanup. `c78e0df1` and `4cc21e18` restored signal handling, asserted a model distinct from the configured default and tracked detached servers after injected shutdown failures.

Re-review through `4cc21e18` led to `d18785c9` and `6c7f4b81`. An interrupted [focused run](../../../scripts/testing/fixtures/fixture-process.ts) now rejects subsequent launches. All POSIX SDK outcomes track potential app-server launches. Review through `6c7f4b81` found that a failed spawn could pass as an unattempted launch. `6ce5c23d` separates the two receipts. Both final code reviews of `31d1ae3a..6ce5c23d` found no remaining actionable issues.

## Verification

- Focused checks covered all synthetic retention outcomes, invalid CLI inputs, [signal forwarding and subsequent launch rejection](../../../test/test-runner/fixture-context.app.test.ts) and [failed spawn cleanup](../../../test/codex-benchmark/shared-shutdown-cleanup.app.test.ts). An initial run rejected six callers before launch. Adding the missing shutdown deadlines resolved those failures.
- At `6c7f4b81`, `bun run test:unit` passed 2,832 cases and `bun run test:integration:codex` passed 20 cases across six files. Installed Codex used temporary homes and predetermined responses for model requests. No live inference or personal sessions were used.
- `bun run test:integration:app` passed 2,863 cases at `4cc21e18` and again at `6ce5c23d` after the final fixture changes. All three managed suites completed cleanup without retaining results.
- Lint, formatting, local documentation links and `git diff --check` passed. Type checking passed for `src`, `scripts`, `test` and root TypeScript files. Unrestricted `bunx tsc --noEmit` still reports six errors in two ignored playground scripts.
