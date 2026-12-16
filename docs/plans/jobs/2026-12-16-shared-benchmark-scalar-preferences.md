---
title: "Shared CLI settings for Codex benchmarks implementation"
created-date: 2026-12-16
status: in-progress
agent: codex
---

## Scope

Track the [implementation plan](../plan-2026-12-16-shared-benchmark-scalar-preferences.md) against the [shared settings research](../../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md). Review ranges end at the tested change. Later evidence updates are separate.

## Baseline

At `006540b1`, `doctor config --no-auto-config --config sample.toml --json` reproduced the [three original cases](../../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md#current-behavior). The two-case benchmark defaulted to `keep` for eight scheduled trials. Shared retention alone left the benchmark hidden. Invalid shared retention produced a `helper` issue and exit status 2 while the benchmark remained valid.

On macOS ARM64, Bun 1.4.5 passed 31 focused schema, validation and resolution tests. The full `bunx tsc --noEmit` check reported five existing errors in an ignored playground script.
