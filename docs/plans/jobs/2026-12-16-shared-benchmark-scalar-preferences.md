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

## Phase 2. Benchmark execution and Doctor reporting

[Doctor](../../../src/cli/configuration/resolution.ts) now shows benchmark settings when a file declares the section or sets a shared preference, including invalid values. The [simulated benchmark tests](../../../test/codex-benchmark/benchmark-configuration.app.test.ts) compare Doctor’s workload and settings with requests and cleanup for warm-ups and measured trials.

### Verification

At `ec0b7f3e`, macOS ARM64 and Linux ARM64 passed all 104 focused cases with Bun 1.4.5.

```sh
bun test ./test/doctor/commands/configuration.app.test.ts \
  ./test/doctor/actions/configuration.unit.test.ts \
  ./test/doctor/actions/report-projections.unit.test.ts \
  ./test/codex-benchmark/benchmark-configuration.app.test.ts \
  ./test/cli-foundations/configuration/helper-execution.app.test.ts \
  ./test/codex-benchmark/benchmark-composition.app.test.ts --path-ignore-patterns '**/fixtures/**'
```

Both platforms repeated the Phase 1 lint, format, type and build checks successfully, with the same macOS type-check limitation. Linux passed `bun run test:unit` (2,874 cases) and `bun run test:integration:app` (2,944 cases).

- The built Node.js 26.15.0 CLI reported eight scheduled trials with shared `delete`, four with retention alone and exit status 2 with both dependent sections blocked for invalid retention. Both platforms checked text and JSON for those three examples and 12 more cases. For each shared key, the extra checks covered a valid value in each of `[cli]` and `[interactive]` alone and a shared error alongside an error in either command section.
- The synthetic server recorded eight matching completions and eight deletions. Explicit `keep` prevented cleanup in combined and isolated runs. For the benchmark-only Preset, only combined loading sent the automatic provider and effort. Unconfirmed completion skipped deletion. A rejected deletion preserved the completed trial and returned exit status 1.
- Configuration inspection and benchmarks with invalid shared settings made no launch attempts. The guard restricted benchmark launches to the fixture. Direct helpers and both Interactive entry points retained their own settings. No live inference ran.

### Review

Review of `7bfd8666..b115e43f` found two gaps. The initial runs used isolated homes and a validated synthetic server, but some tests lacked the separate spawn guard. They also omitted the exit status check after a rejected deletion. After both fixes and the reruns above, implementation, independent, maintainability and coverage reviews of `7bfd8666..ec0b7f3e` found no remaining actionable issues.
