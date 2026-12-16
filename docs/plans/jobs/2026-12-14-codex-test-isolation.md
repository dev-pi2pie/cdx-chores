---
title: "Standalone Codex test isolation"
created-date: 2026-12-14
status: completed
agent: codex
---

## Scope

The [managed suites](2026-12-13-codex-integration-test-consolidation.md) isolate Codex from personal accounts. Direct test runs bypass the managed environment, and the concurrent shutdown driver could start a benchmark with the caller’s settings if launched alone. This task covers test infrastructure only.

## Checklist

- [x] Guard benchmark drivers before starting either a synthetic server or a loopback request.
- [x] Isolate SDK execution and discovery probes, including intentional Codex home variations.
- [x] Migrate data and Markdown PDF command tests to isolated synthetic execution.
- [x] Verify focused runs, the managed suites and cleanup against the [testing guide](../../guides/testing.md#codex-test-isolation).
- [x] Review the implementation range and resolve findings.

## Isolation changes

- The [command launcher](../../../test/helpers/codex-fixture-environment.ts) gives data and Markdown PDF tests temporary homes and a [synthetic executable](../../../test/helpers/fixtures/codex-fixture.mjs). Data tests copy only the required DuckDB extension from the existing cache.
- The [transport](../../../test/codex-adapters/direct/fixtures/transport-probe.ts) and [environment parity](../../../test/codex-info/fixtures/environment-parity.ts) probes use named files. Preloaded guards check the executable selected by the SDK or discovery before spawning.
- Benchmark drivers compare their synthetic servers with the checked-in files. The [installed SDK probes](../../../test/codex-benchmark/fixtures/loopback.ts) check the isolated environment and confirm the current loopback provider’s identity before sending a prompt.

## Verification

Focused runs covered synthetic caller credentials, executable replacement, both concurrent servers, SDK retention, provider identity, data commands and Markdown PDF reports. The shutdown controls inject a missing executable at the spawn boundary so they still exercise `ENOENT` and verify that no server started.

`bun run test:all` passed 2,840 unit, 2,884 application, 21 Codex and 114 Pandoc cases. The runner completed cleanup and retained no results. No live model requests were made.

Lint, formatting, documentation links and `git diff --check` passed. TypeScript passed for the root files, `src`, `scripts` and `test`. An unrestricted check reported five errors in an unrelated ignored playground script.

## Review

Review of `9e46fb8f..5d9bf108` led to checkout-based fixture references, an explicit environment allowlist for SDK probes and rejection tests in `1d26fb9f`. The [stale-provider regression](../../../test/codex-benchmark/speed-wiring.codex.test.ts) now exercises both SDK drivers and verifies that neither sends a prompt when the provider ID changes. Final code reviews of `9e46fb8f..367a40d5` found no remaining actionable issues.
