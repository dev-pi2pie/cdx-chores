---
title: "CLI configuration behavior refinement implementation"
created-date: 2026-12-15
modified-date: 2026-12-15
status: completed
agent: codex
---

## Scope

Track the [implementation plan](../plan-2026-12-15-cli-configuration-behavior-refinement.md) against the [settled configuration behavior](../../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#settled-decisions). Each phase records the tested revision and review range separately from later checklist updates.

## Baseline

At `060cb22f`, `bun test ./test/cli-foundations/configuration/argv.unit.test.ts` passed 2 cases. The focused application run passed 31 cases across startup, Doctor configuration, palette routing, root UX, benchmark configuration and benchmark validation. Run these six `.app.test.ts` files with `bun test` and `--path-ignore-patterns '**/fixtures/**'`. The benchmark fixture launcher requires process observation.

`bunx tsc --noEmit` reported five existing errors in an ignored benchmark script under `examples/playground/tmp_md_pdf/`. The same check passed with a temporary project extending the repository configuration and excluding that scratch directory and `node_modules`.

## Phase 1. Global option parsing and selector resolution

[Argument normalization](../../../src/cli/program/argv.ts) resolves all eight selector combinations before discovery. It rejects duplicate logical options, including aliases, and checks Doctor placement after extracting globals. It preserves local values, the positional tail and the insertion point of the named file among repeatable benchmark arguments. [Startup](../../../src/command.ts) applies runtime display defaults separately from explicit CLI options.

At this internal checkpoint, the parser selects `combined` for `--config FILE` alone. Startup still passes `explicit` to the existing loader, so only the named file loads and Doctor reports `explicit`. Phase 2 will connect combined discovery. Phase 3 will use the preserved position for Preset composition.

### Verification

At `487be14e`, `bun run test:unit` passed 2,843 cases and `bun run test:integration:app` passed 2,889 cases with no failures or skips. `bun run lint`, `bun run format:check`, the scoped type check and `git diff --check 060cb22f..487be14e` passed. The unrestricted type check reproduced only the five baseline errors.

- [Parser tests](../../../test/cli-foundations/configuration/argv.unit.test.ts) cover selector order, omitted display overrides, local values and the exact arguments on either side of the selector for repeated cases and both matrix axes.
- [Doctor tests](../../../test/doctor/commands/configuration.app.test.ts) cover all five documented placements and verify that help, version and rejected invocations skip loading. A separate check varied selector and display positions around `doctor config --json`. All 192 valid combinations loaded once and all 128 conflicting or repeated combinations exited with status 2 before loading.
- [Local value tests](../../../test/cli-foundations/color/palette-routing.app.test.ts) confirm that both disabling selectors can be literal text. The [simulated benchmark](../../../test/codex-benchmark/benchmark-configuration.app.test.ts) retained the file's session policy and honored `--runs 1` on either side of the selector. Moving `--runs` before the command failed before benchmark startup.

### Review

The implementation review and independent review of `060cb22f..487be14e` found no actionable issues. The coverage and maintainability reviews reached the same conclusion. The subsequent checklist and evidence update changes documentation only.

## Phase 2. Configuration discovery, file roles and identity

### 2.1 Discovery and classification

[Discovery](../../../src/cli/configuration/discovery.ts) now selects automatic and named files independently and records skipped scopes. [Classification](../../../src/cli/configuration/paths.ts) compares the requested final filename and containing directory against the working directory and all effective User directories. Project takes priority on overlap. A custom filename stays a Preset across links. Startup still loads a named file alone pending the shared-file work in 2.2.

#### Verification

At `43ce6665`, `bun run test:unit` passed 2,846 cases on both macOS and Linux ARM64. `bun run test:integration:app` passed 2,890 cases on macOS. On Linux ARM64, focused Bun runs passed 17 unit cases and 21 application cases across discovery, argument normalization, Doctor, loading and startup.

[Discovery tests](../../../test/cli-foundations/configuration/discovery.unit.test.ts) covered XDG overrides, fallbacks, shadowed selections, skipped probes and simulated Windows paths. [Native fixtures](../../../test/cli-foundations/configuration/loader.app.test.ts) covered directory aliases, POSIX parent traversal and custom names on symbolic and hard links. Additional checks on case-sensitive and case-insensitive filesystems verified reserved filename spelling, candidate order and inaccessible User directories. Windows filesystem behavior remains unverified.

`bun run lint`, `bun run format:check`, the scoped type check and `git diff --check` passed on macOS. `bunx tsc --noEmit` passed on Linux ARM64 and reproduced only the five baseline errors on macOS.

#### Review

The implementation and independent reviews of `a58c11ef..43ce6665` found no actionable issues. Coverage and maintainability reviews agreed. The following documentation commit records these results and checks off the three discovery outcomes.

### 2.2 Shared physical files

[Startup](../../../src/command.ts) now loads the named file alongside automatic User and Project settings. Use `--no-auto-config --config FILE` to load it alone. The [loader](../../../src/cli/configuration/loader.ts) groups opened regular files by device and inode. Each group has one owner, in priority order from Explicit to Project to User. [Doctor](../../../src/cli/doctor/configuration/report.ts) retains every selection and points each shared entry directly to its owner. Conflicting formats produce one masked file-wide issue without parsing that group.

#### Verification

At `1902f1fd`, `bun run test:unit` passed 2,846 cases and `bun run test:integration:app` passed 2,896 cases on each of macOS and Linux ARM64, with no failures or skips. An earlier Linux run at `dc9c4b80` had 11 intermittent failures in [shutdown cleanup tests](../../../test/codex-benchmark/shared-shutdown-cleanup.app.test.ts). A diagnostic rerun reproduced the [test runner](../../../scripts/testing/reports/report-storage.ts) rejecting freshly written JUnit reports as stale. The freshness check is unchanged.

[Loader tests](../../../test/cli-foundations/configuration/loader.app.test.ts) verified independent copies, matching paths, symbolic and hard links, all pairwise overlaps and three-way sharing. They checked parse and validation counts, shadowed candidates and continued inspection after a conflict. [Startup](../../../test/cli-foundations/configuration/startup.app.test.ts) and [Doctor](../../../test/doctor/commands/configuration.app.test.ts) tests covered inherited settings, isolation, failures before writes and masked recovery guidance.

On both platforms, `bun run build` passed and 14 checks of the built CLI on Node.js 26.15.0 covered all four discovery modes, three formats, source roles, text and JSON output, and recovery hints. The [loader limit probe](../../../scripts/spikes/cli-configuration-limits.mjs) passed all six byte-boundary cases with and without a BOM. Open descriptor counts stayed constant over 250 additional loads per platform across success, conflict, missing file, directory and size-limit cases. Windows coverage used simulated discovery inputs only.

`bun run lint`, `bun run format:check`, the scoped type check and `git diff --check` passed on macOS. `bunx tsc --noEmit` passed on Linux ARM64 and reproduced only the five baseline errors on macOS.

#### Review

Independent review of `c39ba93f..dc9c4b80` and `a58c11ef..dc9c4b80` found that the suggested Doctor command omitted the selectors needed to reproduce a conflict. The [recovery hint](../../../src/cli/program/configuration.ts) now tells users to reuse the same file and, for isolated loading, `--no-auto-config`. It keeps the path masked.

The implementation and independent reviews found no remaining actionable issues in Phase 2.2 (`c39ba93f..1902f1fd`) or cumulative Phase 2 (`a58c11ef..1902f1fd`). Coverage, maintainability and security reviews agreed. The subsequent documentation update records the results and checks off the three shared-file outcomes. Preset comparison composition remains in Phase 3 and final Doctor role labels remain in Phase 5.

## Phase 3. Preference resolution and Preset composition

### 3.1 General preference resolution

The existing [resolver](../../../src/cli/configuration/resolution.ts) already applied scalar precedence and validated each distinct file independently. [Regression tests](../../../test/cli-foundations/configuration/resolution.unit.test.ts) now cover three layers, explicit `false`, omissions and independent errors that survive overrides. [Helper](../../../test/cli-foundations/configuration/helper-execution.app.test.ts) and [benchmark](../../../test/codex-benchmark/benchmark-configuration.app.test.ts) fixtures verify provider and retention choices during combined and isolated execution. No runtime changes were needed.

#### Verification

At `3f267ccc`, `bun run test:unit` passed 2,848 cases on both platforms and `bun run test:integration:app` passed 2,899 cases on macOS. On Linux ARM64, 12 runner scheduling, presentation and shutdown cleanup cases failed. A full Linux ARM64 rerun at `56b4960a` passed all 2,848 unit and 2,899 application cases without changes to the runner.

At `56b4960a`, focused `bun test` runs passed 22 unit and 31 application cases on both platforms. `bun run build` and five Node.js 26.15.0 checks per platform verified Doctor and synthetic benchmark behavior with automatic discovery enabled and disabled, plus rejection of an overridden invalid run count. No prompts went to a live provider.

`bun run lint`, `bun run format:check`, the scoped type check and `git diff --check` passed on macOS. The unrestricted `bunx tsc --noEmit` passed on Linux ARM64 and reproduced only the five baseline errors on macOS.

#### Review

Independent review of `9691b355..3f267ccc` found that the new benchmark cases could time out before the synthetic process completed cleanup. The per-case timeout now covers the execution deadline, grace period and cleanup allowance. The implementation, independent, coverage and maintainability reviews of `9691b355..56b4960a` found no remaining actionable issues. The subsequent documentation commit records the results and marks both outcomes complete.

### 3.2 Benchmark composition and execution

[Argument parsing](../../../src/cli/program/argv.ts) records how many cases, models and speeds precede `--config`. The [resolver](../../../src/cli/configuration/comparison.ts) inserts Preset entries at those positions and preserves duplicates. An invocation comparison replaces the entire reserved comparison. Scalar flags still win on either side of the selector. [Startup](../../../src/cli/program/configuration.ts) passes the resolved lists to the benchmark and reports conflicting selections or unsafe totals before reading the prompt or starting Codex.

#### Verification

At `42049ff5`, `bun run test:integration:app` passed 2,911 cases on each of macOS and Linux ARM64 with no failures or skips. After the test timeout correction at `8b101a5d`, `bun run test:unit` passed 2,852 cases on each platform. Focused `bun test` runs passed 26 resolver, validation and argument cases, 18 discovery, argument and Doctor cases, and 48 application cases on each platform. The two unit selections overlap. Windows discovery used simulated inputs only.

The [composition tests](../../../test/codex-benchmark/benchmark-composition.app.test.ts) cover all nine keys across five roles. Doctor counted two configured pairs, two warm-ups and six measured trials. With two CLI cases and `--runs 1`, the synthetic server recorded C, A, B, D in both rounds, with four warm-ups and four measured trials. Moving the selector to the end gave C, D, A, B. Selecting the reserved Project file gave C, D. Tests also checked duplicate matrix entries, retention operations and unavailable tiers without fallback. [Rejected invocations](../../../test/codex-benchmark/benchmark-validation.app.test.ts) identified contributing settings and flags and left the startup trace empty.

At `8b101a5d`, `bun run build` and 17 built CLI checks on Node.js 26.15.0 passed on each platform. No prompts went to a live provider. `bun run lint`, `bun run format:check`, the scoped type check and `git diff --check` passed on macOS. The unrestricted `bunx tsc --noEmit` passed on Linux ARM64 and reproduced only the five baseline errors on macOS.

#### Review

Independent review of `8c2c7a80..42049ff5` and `9691b355..42049ff5` found that the [Doctor count tests](../../../test/codex-benchmark/benchmark-configuration.app.test.ts) could time out before their sequential launches finished. The affected benchmark tests now allow 15 seconds per launch, including cleanup. The process deadlines are unchanged. A six-second synthetic Doctor delay passed on both platforms.

The implementation, independent, coverage, maintainability and security reviews found no remaining actionable issues in Phase 3.2 (`8c2c7a80..8b101a5d`) or cumulative Phase 3 (`9691b355..8b101a5d`). The subsequent documentation commit records these results and marks all four outcomes complete.

## Phase 4. Persistent display preferences

The [shared schema](../../../src/configuration-schema.mjs) and [editor schema](../../../scripts/generate-config-schema.mjs) accept a boolean `no-color` and case-insensitive `relative` or `absolute` for `path-style` under `[cli]`. [Startup](../../../src/cli/program/configuration.ts) applies the resolved settings before execution. A helper-only error leaves all three display preferences available to unaffected commands. Global or file-wide errors suppress effective settings.

### Verification

At `b837456e`, `bun run test:unit` passed 2,859 cases on both macOS and Linux ARM64. `bun run test:integration:app` passed all 2,926 cases on macOS. Linux ARM64 passed 2,912 of 2,926 application cases. All 14 failures involved [managed shutdown cleanup](../../../test/codex-benchmark/shared-shutdown-cleanup.app.test.ts). Diagnostic runs at `4bd8cc05` and `b837456e` reproduced the [runner](../../../scripts/testing/reports/report-storage.ts) rejecting freshly written reports whose timestamps fell just outside its one-millisecond allowance. A separate Linux ARM64 rerun of 78 runner tests at `113f1e92` had three failures in cleanup and scheduling. The freshness check is unchanged.

At `113f1e92`, focused `bun test` runs passed 67 unit cases and overlapping selections of 63 configuration, 118 path and command, and 27 prompt cases on each platform. Application selections used `--path-ignore-patterns '**/fixtures/**'`.

`bun run build` and 38 Node.js 26.15.0 CLI checks passed on each platform across TOML, JSONC and JSON. Four Interactive Doctor sessions, four CSV conversions and 12 independent stdout and stderr checks passed on each platform. Taplo checked 11 TOML examples against the generated schema on macOS. Windows coverage used simulated inputs.

An early [Project handoff test](../../../test/markdown-pdf/actions/project-codex/prepared-handoff.app.test.ts) started the real Codex helper with a synthetic document. The turn aborted without a recorded response or token usage. Provider-side processing could not be ruled out. The committed case injects synthetic Profile and Template runners. [Benchmark tests](../../../test/codex-benchmark/benchmark-configuration.app.test.ts) used a guarded synthetic server.

`bun run lint`, `bun run format:check`, the scoped type check and `git diff --check` passed on macOS. The unrestricted `bunx tsc --noEmit` passed on Linux ARM64 and reproduced only the five baseline errors on macOS.

### Review

Review of `4bd8cc05..f03b3453` and `4bd8cc05..2d770fca` caught color in the Doctor chooser and nested prompts, and unsafe quoting in command hints. Reviews of `4bd8cc05..3a5f6f37` and `4bd8cc05..f0887dfa` identified nonprinting and flag-shaped operands. [Prompt presentation](../../../src/cli/prompts/inquirer.ts) now follows the active session. [Shell hints](../../../src/cli/terminal-text.ts) preserve argument boundaries or direct users to enter the command manually. Structured handoffs, destinations and configuration masking stay unchanged.

Review of `4bd8cc05..b837456e` found Windows-incompatible fixtures and shell label expectations. The follow-up changed only tests. The implementation, independent, coverage, maintainability and security reviews found no remaining actionable issues in `4bd8cc05..113f1e92`. The subsequent documentation commit records the results and marks the four outcomes complete.

## Phase 5. Doctor reporting and configuration diagnostics

### 5.1 Discovery and source reporting

[Doctor](../../../src/cli/doctor/configuration/discovery.ts) now explains combined and isolated discovery and labels each selection by its role in the startup snapshot. Shared rows name the final owner even when two paths have the same masked label. JSON keeps its mode and source identifiers.

#### Verification

At `90a32914`, focused `bun test` runs passed 76 cases on both macOS and Linux ARM64 across [discovery](../../../test/cli-foundations/configuration/discovery.unit.test.ts), [configuration output](../../../test/doctor/actions/configuration.unit.test.ts), [Doctor views](../../../test/doctor/actions/report-projections.unit.test.ts) and [command routing](../../../test/doctor/commands/configuration.app.test.ts). Windows coverage used simulated inputs.

On both platforms, `bun run test:unit` passed 2,861 cases and `bun run test:integration:app` passed 2,926 cases with no skips. The [application preflight](../../../scripts/testing/execution/native-cache.ts) rejected a symlinked extension cache on the first attempt. Both reruns used copies of the required extensions. The installed Codex executable was blocked during verification.

`bun run build` and 24 Node.js 26.15.0 checks passed on each platform across TOML, JSONC and JSON. Nine pseudo-terminal captures checked text at widths from 8 to 80 columns and JSON at 9 columns. Four Interactive sessions per platform retained the startup configuration after the selected file changed.

`bunx tsc --noEmit` passed on the tracked files on both platforms. The full macOS checkout reproduced the five baseline errors. `bun run lint`, `bun run format:check` and `git diff --check` passed on macOS.

#### Review

Review of `05fa6e4e..5160bf22` found that alignment padding could split a field that fit with one space. The [renderer](../../../src/cli/doctor/configuration/output.ts) now reduces padding before moving notes or stacking fields. Expanded tests cover exact fits and one column less in all three text views, including wide characters and escaped controls.

The implementation, independent, coverage, maintainability and security reviews found no remaining actionable issues in `05fa6e4e..90a32914`. The subsequent documentation commit records these results and marks all three discovery and reporting outcomes complete.

### 5.2 Effective preferences and diagnostics

[Doctor](../../../src/cli/doctor/configuration/render.ts) now identifies the supplying role and section for each file preference and the responsible role for configuration issues. JSON retains `source` and `sourceSection`. [Projection tests](../../../test/doctor/actions/report-projections.unit.test.ts) compare the same shared-file conflict across summary, details, JSON and dedicated configuration views. [Inspection tests](../../../test/doctor/commands/configuration.app.test.ts) reject workflow flags, block subprocess launches and check that standalone and Interactive Configuration skip dependency checks.

#### Verification

At `03c8d46a`, `bun run test:integration:app` passed 2,927 cases on macOS. On Linux ARM64, 2,926 passed and the [video sequence failure case](../../../test/video/frames/sequence.app.test.ts) reported two written frames instead of four. That case passed on an isolated rerun at the same revision.

At `b74aa5b8`, focused `bun test` runs passed 89 cases on each platform across the four Phase 5.1 selections and [benchmark composition](../../../test/codex-benchmark/benchmark-composition.app.test.ts). Windows coverage used simulated discovery inputs.

`bun run test:unit` passed 2,861 cases on both platforms. `bun run test:integration:app` passed 2,928 cases on macOS. The first Linux ARM64 run passed 2,921 of 2,928, with six [shutdown cleanup](../../../test/codex-benchmark/shared-shutdown-cleanup.app.test.ts) failures and one [scheduling](../../../test/test-runner/runner.app.test.ts) failure. A focused rerun passed 57 of 60 shutdown cases. Subsequent runs passed all 74 shutdown and video sequence cases and all 12 scheduling cases.

The full Linux ARM64 rerun passed 2,926 of 2,928 cases. Both remaining shutdown failures passed in isolation. Diagnostic runs at `05fa6e4e` and `b74aa5b8` reproduced the [report reader](../../../scripts/testing/reports/report-storage.ts) rejecting fresh reports whose timestamps exceeded the one-millisecond allowance. The reader is unchanged.

`bun run build`, 29 built CLI checks and four Interactive sessions passed on Node.js 26.15.0 on each platform. Four additional Doctor inspections left the startup trace empty. The three-run Preset counted two pairs, two warm-ups and six measured trials. With two added CLI cases and one measured round, the synthetic benchmark ran C, A, B, D in both rounds. Doctor counted both pairs in the separate Ultrafast fixture as valid. Synthetic execution ran `model-a=fast` and reported `model-b=ultrafast` as unavailable without substitution. No prompts went to a live provider.

`bunx tsc --noEmit` passed on the tracked files on both platforms. The full macOS checkout reproduced only the five baseline errors. `bun run lint`, `bun run format:check` and `git diff --check` passed on macOS.

#### Review

Review of `37b8fc80..03c8d46a` and `05fa6e4e..03c8d46a` found that a child process could bypass the synthetic startup trace by dropping the executable override. The [launch guard](../../../test/codex-benchmark/fixtures/benchmark-spawn-guard.mjs) now checks the executable and isolated environment at the point of launch. A negative test verifies that it records and rejects an unexpected executable.

The implementation, independent, coverage, maintainability and security reviews found no remaining actionable issues in Phase 5.2 (`37b8fc80..b74aa5b8`) or cumulative Phase 5 (`05fa6e4e..b74aa5b8`). The subsequent documentation commit records these results and marks the three Phase 5.2 outcomes complete.

### 5.3 Managed test report freshness and reliability

The [Phase 5.2 diagnostics](#52-effective-preferences-and-diagnostics) reproduced intermittent rejection of fresh JUnit reports on both the pre-Phase 5 baseline and the implementation revision. The earlier cumulative review covers Phases 5.1 and 5.2.

At `44f39441`, one Linux ARM64 diagnostic sample rejected 3 of 210 immediate writes. Their modification times trailed the wall-clock tickets by 1.413–1.418 ms. In a separate 210-write comparison, all 11 rejected fresh files were created at or after a same-filesystem reference and had matching modification and status change times. None of the 210 deliberately backdated controls qualified.

The [runner’s in-process producers](../../../scripts/testing/orchestration/runner.ts) now create reports exclusively through their tickets. The [reader](../../../scripts/testing/reports/report-storage.ts) compares the file with the writer’s descriptor snapshot, including device, inode, link count, size and nanosecond timestamps. It rechecks the open file and the directory entry after reading.

External Bun reports retain the original one-millisecond cutoff. Without writer evidence, a fresh report that appears older than this cutoff can still be rejected. Widening the allowance to cover the observed lag would admit the control backdated by 1.25 ms. The full suites showed no external report rejection. The [Phase 6 managed runs](../plan-2026-12-15-cli-configuration-behavior-refinement.md#phase-6-documentation-migration-and-final-verification) will check this path again.

#### Verification

On Linux ARM64, `3f1c1d75` and `9fef29be` each passed 10 rapid cycles and three consecutive 72-case focused runs. Their full unit and application suites passed 2,865 and 2,931 cases at `3f1c1d75`, then 2,866 and 2,933 at `9fef29be`.

An earlier focused sequence at each of `3f1c1d75` and `9fef29be` stopped with 71 of 72 cases passing. The [direct stalled-peer fixture](../../../test/codex-benchmark/shared-shutdown-cleanup.app.test.ts) received a process-state parsing error while checking shutdown. This path does not read JUnit reports. The cause remains open. The assertion and timeouts are unchanged.

At `0928ba56`, the same fresh file with simulated clock lag failed against the original reader, passed with the writer snapshot and failed again without it. Three simulated Windows timestamp checks passed using 100 ns increments. Windows filesystem behavior was not tested natively.

On Linux ARM64, `0928ba56` passed 10 consecutive immediate writes, each with a new ticket and an absent owned path. Three consecutive focused `bun test` runs each passed all 72 [scheduling](../../../test/test-runner/runner.app.test.ts) and shutdown cases. `bun run test:unit` passed 2,865 cases and `bun run test:integration:app` passed 2,933, with zero failures, errors or skips. `bun run lint`, `bun run format:check`, `bunx tsc --noEmit` and `git diff --check` passed on the tracked sources.

After Linux verification, one focused `bun test` run on macOS at `0928ba56` passed all 82 report storage, scheduling and shutdown cases. No prompts went to a live provider.

#### Review

Coverage review added [oversized report checks](../../../test/test-runner/report-storage.app.test.ts) and [snapshot comparisons](../../../test/test-runner/report-storage.unit.test.ts) for replacement and mutation. Review through `3f1c1d75` identified that a staged file could share the reference marker’s clock tick. Review through `9fef29be` found a second staging window between marker creation and the final path check. The final fix removes the marker and requires exclusive writer evidence for older reports. The malformed report case now checks the specific XML validation error.

Implementation, independent, coverage, maintainability and security reviews found no remaining actionable issues in Phase 5.3 (`44f39441..0928ba56`) or cumulative Phase 5 (`05fa6e4e..0928ba56`). The subsequent documentation commit records the results and marks the three Phase 5.3 outcomes complete.

### 5.4 Pandoc managed suite execution reliability

In a reported macOS `bun run test:all` run, Application passed in 370.4 seconds. The Pandoc suite received `SIGTERM` at 30,017 ms under its own 30-second limit. Bun reported 113 passes and one failure. The active [highlighting fixture](../../../test/markdown-pdf/direct/code-highlight.pandoc.test.ts) was cancelled before writing `inert.html`, and fixture export subsequently reported the missing file.

Earlier managed timeouts accompanied direct passes of all 114 cases in [30.09 seconds](2026-12-13-internal-structured-data-parsing.md#phase-7-resource-limits-compatibility-and-completion) and [32.03 seconds](2026-12-13-unified-cli-configuration.md#regression-checks). At `11e64704`, macOS reproduced the timeout with `bun run test:integration:pandoc`. Preflight took 62 ms. Execution received `SIGTERM` at 30,011 ms and stopped at 30,080 ms with 113 passes and one cancellation during the final fixture’s version check. Direct `bun test` completed all 114 cases in 29.53 s. The managed baseline was incomplete, so it supports no speedup estimate. Both platforms used Bun 1.4.5 and Pandoc 3.9.

#### Linux ARM64 profile

At `4073e403`, the [fixture helper](../../../test/markdown-pdf/pandoc-support.ts) reuses successful output from an exact `pandoc --version` call within the test process while the executable path, device, inode, change time and size match. Managed preflight remains independent. Standalone tests still probe the installed executable. The helper imposes no version requirement. Each conversion retains its own process and each fixture retains its own working directory, home and temporary directory.

Temporary instrumentation timed the same six files in one direct `bun test` invocation with `--path-ignore-patterns '**/fixtures/**'` per sample, excluding dependency preparation. First runs took 10.705 s before and 11.979 s after. The table gives medians of three subsequent runs per revision with warm caches. Per-file times sum fixture durations within each file before taking the median.

| Pandoc file | Cases | Conversions | Probes before → after | Fixture ms before → after |
| --- | ---: | ---: | ---: | ---: |
| `ast-render` | 92 | 209 | 238 → 1 | 8,053 → 6,820 |
| `cover-text` | 2 | 2 | 2 → 0 | 71 → 59 |
| `list-block-boundaries` | 1 | 52 | 2 → 0 | 283 → 275 |
| `pandoc-language` | 1 | 1 | 1 → 0 | 31 → 26 |
| `ast-title` | 16 | 19 | 16 → 0 | 252 → 173 |
| `code-highlight` | 2 | 11 | 2 → 0 | 1,993 → 2,031 |

Median wall time fell from 10.782 to 9.460 s. Pandoc launches fell from 555 to 295, with version checks taking 1,425 → 12 ms and conversions 8,693 → 8,796 ms. Process observation took 3,502 → 2,227 ms and post-exit draining 4,590 → 3,567 ms. These intervals overlap the launch timings and each other. Fixture cleanup took 13 ms in both profiles.

All 114 cases and 294 real conversions remain, including the list and highlighting loops. Title tests check the suppression decision against the reader’s AST. Rendering tests also check conversion routes, published HTML and renderer input. Keeping both preserves distinct diagnostics. The [synthetic Application case](../../../test/markdown-pdf/direct/pandoc-support.app.test.ts) exposed four extra launches against the original helper. It adds one case without changing existing Application cases, prerequisites or the 420-second limit.

#### Verification

At `4073e403`, Linux ARM64 passed `bun run test:integration:pandoc --keep-results` with 29 ms preflight and 9,322 ms execution. Scratch was removed. All 109 exports matched 100 manifests, and later runs left retained results unchanged. Three managed macOS passes took 18.258, 18.135 and 18.058 s.

At `f84c17a1`, Linux ARM64 and then macOS each passed 49 focused cases covering the fixture helper, [fixture ownership and exports](../../../test/test-runner/fixture-context.app.test.ts), [process lifecycle](../../../test/test-runner/process.app.test.ts) and the [missing Pandoc prerequisite](../../../test/test-runner/prerequisites.app.test.ts). Each `bun run test:integration:pandoc` below passed 114 cases with 166 assertions and no skips, failures or errors. No automatic retries ran.

| Platform | Preflight (ms) | Execution including drain (ms) |
| --- | ---: | ---: |
| Linux ARM64 | 29 | 9,334 |
| macOS, three consecutive runs | 96 / 85 / 84 | 17,928 / 18,023 / 18,096 |

Keep the [30-second execution limit](../../../scripts/testing/suites/suite-policy.ts). The slowest final macOS run left 11,904 ms of headroom. On both platforms, a simulated termination during conversion preserved cancellation as the first error and missing `inert.html` as the export error in both retention modes. Ownership checks confirmed shutdown before cleanup. Default runs left no new artifacts.

On both platforms, 12 additional focused Pandoc requirement and Doctor projection tests passed. With simulated versions, [Doctor](../../../src/cli/doctor/report.ts) accepted 2.0, 2.19, 3.1.11.1, 3.9 and 4.0 for the [PDF version requirement](../../../src/cli/markdown-pdf/requirements.ts). It classified 1.19.2 as unsupported and a nonnumeric build as unverified. DOCX checked availability. Managed preflight recorded all six numeric versions and rejected a missing tool or unreadable version. The fixture helper accepted synthetic 1.19.2, 2.19 and 4.0, and rejected a missing executable. Real conversions used 3.9.

`bun run lint`, `bun run format:check`, `bunx tsc --noEmit` and `git diff --check` passed on the tracked revision. The full macOS checkout still reported the five unrelated errors in the [ignored script](#baseline). No live model requests ran. Full `bun run test:all` verification remains in Phase 6.

#### Review

Review through `4073e403` found that replacing the executable after failure could hide cached failures and the default test timeout could interrupt cleanup. The revised test fails once and succeeds with the same executable, with 45 seconds for six child lifecycles. The [plan](../plan-2026-12-15-cli-configuration-behavior-refinement.md#54-pandoc-managed-suite-execution-reliability) and [test catalog](../../references/test-suite-case-matrices.md#markdown-pdf-pandoc-fixtures) clarify the additional synthetic Application case.

Implementation, independent, coverage, maintainability and security reviews found no remaining actionable issues in Phase 5.4 (`11e64704..f84c17a1`) or cumulative Phase 5 (`05fa6e4e..f84c17a1`). The subsequent documentation commit records the results and marks all four outcomes complete.

## Phase 6. Documentation, migration and final verification

The [migration guide](../../guides/cli-configuration.md#migrating-to-023-canary5) identifies `0.2.3-canary.5` as the first target for the revised behavior. Help, the README and the guides explain when automatic preferences survive, how to isolate a file, and how to control benchmark pairs and session retention. The [configuration](../../references/test-suite-case-matrices.md#cli-configuration) and [benchmark](../../references/test-suite-case-matrices.md#codex-benchmark) catalog entries cover the revised behavior.

### Source and managed suites

At `d4ee2a0b`, focused `bun test` checks of Doctor configuration, benchmark help and comparison order passed 26 cases with 511 assertions. On both Linux ARM64 and macOS ARM64, `bun run lint`, `bun run format:check`, `bunx tsc --noEmit` and `bun run build` passed on tracked files. The full macOS checkout still reported the five [baseline errors](#baseline) in the ignored script.

One `bun run test:all` invocation per platform passed all 5,934 cases and 151,257 assertions with no failures, errors or skips. The table reports test process elapsed time, including drain and excluding preflight. Both runs completed cleanup and retained no new results.

| Suite | Cases per platform | Assertions per platform | Linux ARM64 | macOS ARM64 |
| --- | ---: | ---: | ---: | ---: |
| Unit | 2,865 | 130,897 | 4.576 s | 4.248 s |
| Application | 2,934 | 20,028 | 300.580 s | 400.873 s |
| Codex | 21 | 166 | 9.446 s | 9.316 s |
| Pandoc | 114 | 166 | 11.809 s | 18.221 s |

The slowest Application and Pandoc runs left 19.127 s and 11.779 s under their respective 420 s and 30 s limits. These runs used Bun 1.4.5, Node.js 26.15.0 and Pandoc 3.9. Installed Codex 0.177.4 compatibility checks used isolated sessions and a loopback provider. Benchmark execution used guarded synthetic fixtures. No requests reached a live model.

### Package and examples

After `bun run cli doctor config --no-config --json`, `npm pack --dry-run --json` and `npm pack`, the extracted package passed 96 CLI invocations per Node.js version on each platform (576 total). Node.js 22.24.0, 24.24.0 and 26.15.0 also passed ESM and CommonJS export checks. Windows discovery used simulated inputs only.

Across TOML, JSONC and JSON, text and JSON reports agreed on all four modes. With two Preset cases, `doctor config --config benchmark.toml` inherited five runs from User and compact output from Project for 12 total trials. Adding `--no-auto-config` restored three runs and eight trials. With `--no-config`, no files contributed and Doctor omitted the benchmark section. Moving the selector before, between or after the command names preserved the report.

In a separate [benchmark fixture](../../../test/codex-benchmark/benchmark-composition.app.test.ts), both combined and isolated inspection reported two warm-ups and six measured trials. Inserting the two Preset cases between two CLI cases and setting `--runs 1` produced four warm-ups and four measured trials in the same order in each round. Moving the Preset last changed the order. Selecting a reserved Project file left only the two CLI cases. Inspection and conflicting case and matrix selections started no benchmark process.

The generated schema and packaged CLI agreed on boolean types, path styles and section restrictions. On macOS, Taplo 0.10.0 passed eight positive and negative examples each with a local schema URI and a file directive. Doctor accepted all ten configuration examples from the configuration, benchmark, execution and display guides.

### Review and completion

The 24 [research scenarios](../../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#verification-scenarios) are covered by Phase 1 for parsing, Phases 2 and 5 for discovery and reporting, Phase 3 for precedence and benchmark composition, Phases 4 and 5 for display and diagnostics, and Phase 6 for distribution.

Review through `d1a5c3ec` found that the guide overstated the one-file limit for User settings. The correction distinguishes automatic selection from Explicit User and clarifies directory overlap. On both platforms, a three-file check attributed retention to User, timeout to Project and theme to Explicit User. Only documentation changed after `d4ee2a0b`. At `4fed2a05`, the tracked macOS checks passed again, the rebuilt distribution was byte-identical and the package listed the same 69 files.

Implementation and independent reviews found no remaining actionable issues in Phase 6 (`ffe6df25..4fed2a05`) or the full implementation (`060cb22f..4fed2a05`). Both ranges passed `git diff --check`. The subsequent documentation commit records these results and completes the plan and research.

## 2026-12-15 follow-up. CLI help and test refinement

### Changes

Root, Doctor configuration, benchmark and helper help now focus on invocation. The [benchmark guide](../../guides/codex-benchmark.md#configure-a-comparison) explains how files and flags affect the workload. No parsing or configuration behavior changed.

Removed wording checks and a redundant sample command test. [Registration checks](../../references/test-suite-case-matrices.md#cli-registration) inspect Commander directly. [Benchmark help](../../../test/codex-benchmark/help.app.test.ts) now checks output with missing configuration and prompt files and verifies that Codex never starts.

### Verification

At `f61393f3`, `bun run test:integration:app` passed 2,933 cases and 19,936 assertions on Linux ARM64 with no failures, errors or skips. Cleanup retained no new results. After review fixes at `62e382c6`, focused `bun test` runs across 11 files passed 138 cases and 1,113 assertions on both Linux ARM64 and macOS ARM64. The same macOS selection at `4e252f04` had 139 cases and 1,201 assertions.

At `62e382c6`, lint, formatting, type checking and the build passed on tracked files on both platforms. The full macOS checkout still reported the five [baseline errors](#baseline). With Node.js 26.15.0, the built CLI produced matching help for 13 commands at 80, 100 and 120 columns. ESM and CommonJS help checks passed. The three Doctor examples launched no Codex process. The two benchmark examples ran eight and four guarded synthetic trials respectively. No live model requests ran.

### Review

Review through `e96cb1e5` found an ambiguous speed default and a gap in root option coverage. Help now states the default explicitly. The [root test](../../../test/cli-foundations/commands/root-ux.app.test.ts) checks visible selectors, display options and the shared path aliases. Hiding `--color-theme` made the check fail. Implementation and independent reviews found no outstanding issues in `4e252f04..62e382c6`.

## 2026-12-15 follow-up. Benchmark refusal tests

The macOS report showed two five-second timeouts and a third failure without an error trace. All three passed in isolation. With one CPU available on Linux ARM64, nine of ten concurrent benchmark rows timed out. As of `e10da45d`, the [submission evidence tests](../../../test/codex-benchmark/turn-recovery.app.test.ts) run one caller and its app-server at a time. All ten rows passed under the same constraint with 136 assertions. Both callers retain the same cases and deadlines.

## 2026-12-15 follow-up. Inline prompt color

At `503b0137`, [inline suggestions and hints](../../guides/cli-output-and-color.md#disable-color-explicitly) follow the effective color setting and output stream. All 54 focused tests passed on Linux ARM64 and macOS ARM64 with `NO_COLOR` absent and empty. Interactive rename checks covered file, flag and environment overrides, color-enabled output, completion and simple input.

### Verification of both fixes

At `503b0137`, Linux ARM64 passed `test:unit` and `test:integration:app`. macOS ARM64 passed `test:all` with 2,866 Unit, 2,933 Application, 21 Codex and 114 Pandoc cases. Application took 416.39 seconds on macOS, leaving 3.61 seconds before the suite deadline. No live model requests ran.

Both platforms retained the same 2,933 Application cases as `0c62b7a8`. JUnit now counts 262 existing assertions from the serialized rows and seven new prompt assertions. Lint, formatting, type checking and the build passed on tracked files. The full macOS checkout reproduced the five [baseline errors](#baseline).

Implementation and independent reviews found no outstanding issues in `0c62b7a8..503b0137` or the full `canary...dev` diff (`a359738e..503b0137`).
