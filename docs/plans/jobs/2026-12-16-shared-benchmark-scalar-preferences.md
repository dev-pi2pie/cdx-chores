---
title: "Shared CLI settings for Codex benchmarks implementation"
created-date: 2026-12-16
modified-date: 2026-12-16
status: completed
agent: codex
---

## Scope

This record covers the [implementation plan](../plan-2026-12-16-shared-benchmark-scalar-preferences.md) based on the [shared settings research](../../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md). Review ranges end at the tested change. Later evidence updates are separate.

## Baseline

At `006540b1`, `doctor config --no-auto-config --config sample.toml --json` reproduced the [three original cases](../../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md#previous-behavior). The two-case benchmark defaulted to `keep` for eight scheduled trials. Shared retention alone left the benchmark hidden. Invalid shared retention produced a `helper` issue and exit status 2 while the benchmark remained valid.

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

## Phase 3. Documentation, migration and final verification

The [CLI guide](../../guides/cli-configuration.md#field-precedence-matrix) now covers precedence, migration and Doctor output. The README, execution and benchmark guides, editor descriptions and test catalog use the same rules. Regenerating the schema and comparing it with `e734f318` after removing descriptions showed no change to accepted keys or values.

### Source verification

Verified `c9d29969` and the preflight fix at `bd8b5502` on Linux ARM64 first, then macOS ARM64. Both used Bun 1.4.5, Node.js 26.15.0, Codex CLI 0.178.0 and Pandoc 3.9. Both passed `bun run lint`, `bun run format:check`, `bunx tsc --noEmit` on tracked files and `bun run build`. The full macOS checkout still reported the five baseline errors in the ignored script. Git was 2.56.0 on Linux and 2.53.0 on macOS.

At `c9d29969`, the Phase 2 `bun test` command plus `schema.unit.test.ts`, `resolution.unit.test.ts`, `validation.unit.test.ts` and `editor-schema.app.test.ts` from [configuration tests](../../../test/cli-foundations/configuration/) passed 144 cases per platform. Running `bun test` on the [helper retention file](../../../test/codex-benchmark/helper-retention-routing.codex.test.ts) passed both cases separately. The first Linux checks caught a formatting issue and showed that two SDK tests relied on an enclosing Git repository. The fixture now verifies the loopback provider and initializes its own temporary repository. The installed CLI still checks repository trust.

After the preflight change, `bun test ./test/test-runner/prerequisites.unit.test.ts ./test/test-runner/prerequisites.app.test.ts` passed 22 cases on each platform, including the missing Git case. The results below exclude an interrupted Linux run.

Both platforms passed `bun run test:all` at `bd8b5502`.

| Platform | Unit | Application | Codex | Pandoc | Failed | Skipped |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Linux ARM64 | 2,874 | 2,945 | 21 | 114 | 0 | 0 |
| macOS ARM64 | 2,874 | 2,945 | 21 | 114 | 0 | 0 |

The Codex suite used the installed CLI for protocol and discovery checks. Requests went to an isolated loopback provider with predetermined answers. No live inference ran.

### Built-package verification

At `c9d29969`, `bun run cli doctor config --no-config --json`, `npm pack --dry-run --json --ignore-scripts` and `npm pack --json --ignore-scripts` passed. The incremental macOS build included three older CommonJS chunks. Clean builds from the frozen lockfile produced 69 package files with identical contents on both platforms. The preflight change touched only test tooling and its regression test.

For each platform and Node.js version (22.24.0, 24.24.0 and 26.15.0), the extracted `0.2.3-canary.7` package passed these checks.

- ESM and CommonJS `runCli` calls resolved shared retention and reported the expected embedded version.
- Doctor accepted all 11 configuration blocks from the three guides. Text and JSON agreed on eight cases in each of TOML, JSONC and JSON, covering defaults, sources, visibility, overrides and invalid settings. Additional checks covered Project over User, file bypass and isolated Presets.
- The launch guard rejected an unexpected executable. Four simulated comparisons ran 32 trials using `model-b=fast` and `model-a=ultrafast`. The server recorded the expected provider and effort, eight deletions under shared `delete` and no cleanup with `--session-retention keep` or with the `keep` Preset in combined and isolated modes. Configuration inspection and invalid shared settings started no Codex process.

Taplo 0.10.0 accepted four valid TOML files and rejected four invalid ones on macOS. Taplo was unavailable on Linux. Windows coverage was limited to simulated inputs.

### Review

Phase 3 review of `e734f318..c9d29969` and full review of `006540b1..c9d29969` found that the Codex suite could pass preflight without Git. The runner now checks Git and records its version. Implementation, independent, documentation, maintainability and coverage reviews of `e734f318..bd8b5502` and `006540b1..bd8b5502` found no remaining actionable issues.

## Final outcome

All 18 outcomes in the [implementation plan](../plan-2026-12-16-shared-benchmark-scalar-preferences.md) are complete for `0.2.3-canary.7`. The final evidence and status updates follow the tested revision. Publishing and stable release notes remain separate.
