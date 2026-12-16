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

## Phase 1. Shared settings and validation

[Resolution](../../../src/cli/configuration/resolution.ts) and [validation](../../../src/cli/configuration/validation.ts) use the same three shared keys. The benchmark checks both sections in each file before moving to the next. Invalid shared values block helpers and benchmarks. Helper-only errors still allow valid benchmark settings from the same file.

### Verification

At `06a86d40`, macOS ARM64 and Linux ARM64 passed 53 focused `bun test` cases across schema, resolution, validation, startup and [benchmark configuration](../../../test/codex-benchmark/benchmark-configuration.app.test.ts). The initial macOS run lacked process observation. All 53 passed with that prerequisite available. Linux passed `bun run test:unit` (2,874 cases) and `bun run test:integration:app` (2,933 cases). Benchmark sessions were synthetic. No live inference ran.

Run the focused checks from the repository root.

```sh
bun test ./test/cli-foundations/configuration/resolution.unit.test.ts \
  ./test/cli-foundations/configuration/schema.unit.test.ts \
  ./test/cli-foundations/configuration/validation.unit.test.ts \
  ./test/cli-foundations/configuration/startup.app.test.ts \
  ./test/codex-benchmark/benchmark-configuration.app.test.ts --path-ignore-patterns '**/fixtures/**'
```

Both platforms passed `bun run lint`, `bun run format:check` and `bun run build`. Linux passed `bunx tsc --noEmit`. Because of the baseline errors, macOS used `bunx tsc -p <project> --noEmit` with a temporary project extending the repository's `tsconfig.json` and including only `src/**/*`, `test/**/*`, `scripts/**/*` and root `*.ts`. With Node.js 26.15.0, both built CLIs reported shared `delete` for eight scheduled trials and `shared` for invalid retention. The retention-only file still omitted the benchmark pending Phase 2.

An ad hoc macOS check compared the resolved value, source and section for all 128 presence combinations per key (384 total). It varied each key independently in `[cli]` and `[codex-bench]` across User, Project and named files, then on the command line. The existing trial-count cases retained their workload, missing axes and duplicate order.

### Review

Implementation, independent, maintainability and coverage reviews of `a5c469ce..06a86d40` found no actionable issues.
