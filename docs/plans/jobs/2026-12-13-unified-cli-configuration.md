---
title: "Unified CLI configuration implementation"
created-date: 2026-12-13
modified-date: 2026-12-14
status: completed
agent: codex
---

## Scope

Track the eight phases of the [implementation plan](../plan-2026-12-13-unified-cli-configuration.md) against the [configuration research](../../researches/research-2026-12-13-unified-cli-configuration.md). The [parser handoff](2026-12-13-internal-structured-data-parsing.md#cli-handoff) at `c60e632c` supplies the [verified formats](2026-12-13-internal-structured-data-parsing.md#phase-6-format-conformance-and-cross-format-verification) with limits of 32 levels, 65,536 nodes and 256 characters per numeric token. The CLI owns the 1 MiB file limit.

## Baseline

At `a0bd1341`, Bun 1.4.5 and Node.js 26.15.0 passed lint, formatting, 2,800 unit cases, 2,830 application cases, repository-scoped type checking and the package build. The ESM CLI entry measured 1,224,415 bytes. The default `bunx tsc --noEmit` reported six existing errors in two ignored playground scripts. Repository checks use the same compiler options for source, tests, scripts and root TypeScript files.

## Recurring checks

Verification includes lint, formatting, repository-scoped type checking, a fresh package build and command-line smoke checks with Node.js. Review ranges end at the implementation or test revision. Later checklist and evidence commits are separate.

## Phase 1. Configuration schema and value normalization

Added the [command schemas](../../../src/cli/configuration/schema.ts) and shared input normalization. Model and provider IDs preserve case. Omitted preferences stay absent. The CLI accepts mixed-case choices and Codex duration units while internal execution validators remain strict. Updated the affected guides and [test catalog](../../references/test-suite-case-matrices.md#cli-configuration).

At `ab9b1587`, 2,809 unit, 2,829 application and 41 isolated Codex cases passed. The previous uppercase rejection case moved into combined positive coverage. Packaged CLI checks exercised theme selection, case speeds, timeout bounds, repetition and conflicts without inference.

Review of `a0bd1341..ab9b1587` identified missing coverage of the full canonical helper key set and the unsupported effort `super-high`. The test-only follow-up at `872fb60d` passed 2,810 unit cases, all 32 affected command-option cases and recurring checks. Re-review of `a0bd1341..872fb60d` found no outstanding issues.

## Phase 2. File discovery and parsing

The [loader](../../../src/cli/configuration/loader.ts) selects one file per applicable source, checks file identity and bounds reads on open handles. Tests simulate macOS, Linux, Windows and WSL naming rules. Native filesystem checks on macOS cover overlapping paths, hard and symbolic links, directories, dangling links and a named pipe without a writer. Permission failures use injected probes.

At `c5daa602`, 2,834 application cases passed. Review of `4d060122..645b2b15` found that Windows could resolve a drive-relative path against another drive's ambient working directory and that cleanup could misidentify replaced files or directories. The fix rejects ambiguous paths before opening, compares directory identities at full precision and keeps each spike file open through its ownership check.

At `f37506f1`, 2,816 unit cases, all five loader application cases and recurring checks passed. Node.js loaded all three formats. Simulated short, failed, truncated and growing reads closed all handles. Re-review of `4d060122..f37506f1` found no outstanding issues.

### Manual loader verification

At `f37506f1`, the [loader spike](../../guides/testing.md#configuration-loader-resource-checks) checked JSON files against the production byte limit. Each size includes the BOM when present. The [parser spike](2026-12-13-internal-structured-data-parsing.md#manual-resource-verification) covers in-memory parser limits separately.

| Bytes | Without BOM | With UTF-8 BOM |
| ---: | --- | --- |
| 1,048,575 | Loaded | Loaded |
| 1,048,576 | Loaded | Loaded |
| 1,048,577 | Rejected before decoding | Rejected before decoding |

Default runs, simulated cancellation and a failed summary write left no run artifacts. A replaced fixture stopped cleanup and reported its relative path. `--keep-results` saved only `summary.json` and printed its path to stderr. Verification removed its own retained report and replacement fixture. Help, invalid arguments and a smoke check of shared parser workspace cleanup also passed.

## Phase 3. Preference resolution and validation

The [validator](../../../src/cli/configuration/validation.ts) collects issues from each selected file and maps diagnostic positions on demand. The [resolver](../../../src/cli/configuration/resolution.ts) applies precedence, preserves sources and distinguishes invalid sections from blocked ones. It replaces benchmark comparisons as a unit and [checks workload counts](../../../src/cli/configuration/workload.ts) without generating pairs or trials.

Review of `40b99e81..39cb75c1` found that hiding an unconfigured benchmark from Doctor also removed the default counts needed for execution. Reusing a caller's CLI list could also change the snapshot after counting. The resolver now keeps counts for every valid benchmark and copies CLI inputs. A default comparison schedules one warm-up and three measured trials.

The application run started at `39cb75c1` had one failure in the [stalled peer shutdown fixture](../../../test/codex-benchmark/shared-shutdown-cleanup.app.test.ts). The case passed in isolation. At `26dec831`, the full application rerun passed all 2,834 cases. All 2,828 unit cases and recurring checks passed. The unrestricted type check still reports the six baseline playground errors.

Node.js checks of the private loader and resolver covered all three formats and file modes, source attribution, changes after startup and snapshot isolation. Re-review of `40b99e81..26dec831` and the combined range `a0bd1341..26dec831` found no outstanding issues.

### Handoff to CLI startup

The CLI accepts the updated flag values. File discovery and resolution remain internal. [CLI startup](../plan-2026-12-13-unified-cli-configuration.md#phase-4-cli-startup-and-global-options) will supply explicit CLI preferences, load the selected files and share the resulting snapshot. Doctor and workflow integration remain open.

## Phase 4. CLI startup and global options

[CLI startup](../../../src/command.ts) routes both Interactive entry points through one pre-action hook. It [loads the selected files](../../../src/cli/program/configuration.ts), captures only explicit preferences, resolves the palette and blocks affected commands before work begins. Standalone Doctor remains available for recovery. Help and version bypass discovery. The [color guide](../../guides/cli-output-and-color.md) explains theme precedence.

The managed run started at `e23ab144` passed 2,837 application cases. Review of `7e97a1f0..e23ab144` identified flag-shaped values consumed as global selectors after a subcommand and a lost cancellation status during palette preparation. The [argument scanner](../../../src/cli/program/argv.ts) now respects ancestor options. Version and diagnostic styling preserve exit 130 on cancellation. Regression checks cover Dark fallback and distinguish top-level Doctor from DuckDB Doctor.

At `e342c944`, 2,830 unit cases, 25 focused application cases and recurring checks passed. The packaged Node.js CLI exercised all three file modes, user and project theme precedence, automatic fallback, recovery, selector conflicts, non-TTY startup and masking of external paths with `--absolute`. Re-review of `7e97a1f0..e342c944` found no outstanding issues. Helper and benchmark execution still await integration.

## Phase 5. Doctor configuration inspection

[`doctor config`](../../../README.md#doctor) reports [effective settings and their sources](../../../src/cli/doctor/configuration/report.ts), benchmark counts and corrective actions without running dependency checks. [General Doctor](../../../src/cli/actions/doctor.ts) includes configuration health alongside its existing checks. At this stage, [Interactive Configuration](../../../src/cli/interactive/index.ts) read the startup snapshot and returned to the menu. [Phase 7.2](#phase-72-doctor-configuration-presentation-and-interactive-behavior) changed the final step.

Review of `74228ded..43eda23f` found that Commander could dispatch a misplaced `config` after `--` and that a format conflict left one selection without a validation status. The [argument scanner](../../../src/cli/program/argv.ts) now rejects misplaced targets before discovery. When two selections refer to the same file with different formats, Doctor marks both invalid and reports one issue with one action.

The first application run overlapped edits and failed against inconsistent source files. At `983c8c04`, the full rerun passed 2,843 application cases. All 2,832 unit cases and recurring checks passed. The unrestricted type check still reports the six baseline playground errors. Re-review of `74228ded..983c8c04` and the combined range `a0bd1341..983c8c04` found no outstanding issues.

Packaged Node.js checks covered all three file modes, text and JSON, package version, masked paths, terminal controls, workload counts and exit codes. General Doctor retained its usual exit status and JSON fields with an invalid configuration. [Report tests](../../../test/doctor/actions/configuration.unit.test.ts) verified root labels and aliases with simulated Linux and Windows inputs.

### Handoff to workflow integration

At the end of Phase 5, startup applied the theme and checked relevant sections. Doctor reported helper and benchmark settings. Execution still used flags and defaults pending [helper integration](../plan-2026-12-13-unified-cli-configuration.md#phase-6-interactive-and-direct-codex-helpers) and [benchmark integration](../plan-2026-12-13-unified-cli-configuration.md#phase-7-codex-benchmark-integration).

## Phase 6. Interactive and direct Codex Helpers

[Startup](../../../src/cli/program/configuration.ts) applies file preferences to the selected helper after parsing explicit options. Bare and explicit Interactive sessions share one snapshot. Direct commands and aliases retain their activation rules and scoped timeouts. [Interactive retention](../../../src/cli/interactive/session-retention.ts) reports the mode and source once per helper selection. The [execution guide](../../guides/codex-execution-configuration.md#helper-file-settings) covers project risks and overrides.

Review of `3bec3380..adeec0a2` found that the recorder check stopped at the child environment, configured timeouts and retention lacked request-level evidence, and rename could show retention with no eligible candidates. `ff0c1c53` guards the actual SDK spawn and [checks deadlines and retention requests](../../../test/cli-foundations/configuration/helper-execution.app.test.ts) using a recorder and simulated cleanup. `777301c0` delays the rename notice until candidate filtering succeeds. Empty batches and GIF-only selections stay quiet.

At `777301c0`, 2,836 unit cases, 2,867 application cases and the recurring checks passed. The built Node.js CLI matched Doctor for SQL drafting and honored the model override and the configured request deadline. Synthetic tests covered both entry points, alias scope, cancellation, consent, retries, palettes, wrapping and all three retention modes. Both reviews of `3bec3380..777301c0` found no remaining actionable issues. The unrestricted type check still reported the six baseline playground errors. Installed Codex checks remain in Phase 8.

## Phase 7. Codex benchmark integration

The [benchmark command](../../../src/cli/commands/codex-bench.ts) takes one comparison from the highest-priority source and resolves other preferences independently. [Simulated trials](../../../test/codex-benchmark/benchmark-configuration.app.test.ts) matched Doctor estimates for inherited axes, matrices and duplicate cases. They verified three measured trials by default, two from a file and one with a CLI override, plus one warm-up per occurrence. [Overflow checks](../../../test/codex-benchmark/benchmark-validation.app.test.ts) confirmed exit 2 before prompt reads or server startup and recovery with `--runs 1`. The [benchmark guide](../../guides/codex-benchmark.md#configure-a-comparison) covers project risks and overrides.

Review of `0032598d..f1e6283a` led to `ec3155e8`, which prepares automatic colors before printing retention, restricts launcher environments, records simulated server startup and checks a speed flag replacing file cases. A simulated Light terminal confirmed the retention color. Re-review and the application suite exposed one path-formatting failure. `b798f6a4` permits `USERPROFILE` only when it matches the fixture directory. Further review found inherited properties could disappear after validation. `8676fc46` validates the [exact environment sent to Bun and Node](../../../test/codex-benchmark/fixtures/runner.ts) and tests rejection before launch.

At `b798f6a4`, 2,837 unit and 2,873 application cases passed. After the final fixture-only change at `8676fc46`, all 169 cases across the seven launcher test files and the recurring checks passed. The packaged Node.js CLI honored configured cases and retention, JSON priority and explicit overrides against the simulated server. Both reviews of `0032598d..8676fc46` found no remaining actionable issues. The unrestricted type check still reported the six baseline playground errors. The installed CLI expectation was updated for Phase 8 without running installed Codex.

## Phase 7.2. Doctor configuration presentation and Interactive behavior

[Interactive Configuration](../../../src/cli/interactive/index.ts) now ends the session after printing the original startup snapshot. It preserves the session exit status. The [shared report](../../../src/cli/doctor/configuration/render.ts) shows counts first, distinguishes absent files from unavailable searches and keeps usable settings visible when another section fails. Details and both JSON views retain discovery evidence. The [usage examples](../../../README.md#doctor) explain the file states.

Review of `04c4f5f2..0d12e8da` found that an unavailable user root could hide the project search result, issue rows omitted validation scope and file classification depended on diagnostic codes. `6c7da2f8` shows the project result and issue scope and carries the parse outcome into text rendering without changing either JSON schema. Both reviews of `04c4f5f2..6c7da2f8` found no remaining actionable issues.

At `6c7da2f8`, 2,839 unit cases, 2,874 application cases and the recurring checks passed. The unrestricted type check still reported the six baseline playground errors. [Focused tests](../../../test/doctor/actions/configuration.unit.test.ts) covered simulated Unix and Windows discovery, masking and wrapping. [Palette checks](../../../test/cli-foundations/color/palette-routing.app.test.ts) covered automatic and explicit themes, plain output and JSON.

Ten packaged Node.js checks on macOS covered text and JSON for empty discovery, combined user and project files, an explicit conflict, disabled discovery and a missing explicit file. The [report examples](../../researches/research-2026-12-13-unified-cli-configuration.md#present-configuration-as-a-final-result) matched the build. Isolated command and Interactive checks guarded against process launches and provider connections and confirmed unchanged fixture contents. General Doctor used fixture inspectors. No installed Codex checks ran.

## Phase 7.3. Shared Codex Helper defaults

[Shared helper settings](../../guides/codex-execution-configuration.md#helper-file-settings) now resolve one key at a time. Interactive checks both sections of each file before moving to the next file. Direct helpers read supported `[cli]` keys. Benchmarks keep their own execution settings. Doctor shows the winning section and flags former command paths for migration.

Review of `61416c4e..cdac6f6c` found that Windows fixtures could read the real profile, palette assertions stopped at the report and alias checks stopped at the command action. `5fc7fb8d` isolates both home variables, checks the Light palette on unrelated and benchmark routes after a helper error and [compares a dry-run alias request with Doctor](../../../test/cli-foundations/configuration/helper-execution.app.test.ts). Documentation review clarified which direct suggestions ignore helper choices and why benchmarks use their own section. Both reviews of `61416c4e..fa237210` found no remaining actionable issues.

The managed run started at `5fe5f016` and passed 2,839 unit cases and 2,876 application cases before the final fixture checks. At `5fc7fb8d`, 63 focused cases passed across 13 files, along with lint, formatting and repository-scoped type checking. The fresh Node.js build passed isolated Doctor text and JSON checks for automatic, explicit and disabled files, precedence, migration and helper errors. The unrestricted type check still reported the six baseline playground errors. Codex requests used synthetic fixtures only.

## Phase 7.4. Configuration schema generation and editor support

The CLI and [Node generator](../../../scripts/generate-config-schema.mjs) share [section and value definitions](../../../src/configuration-schema.mjs). The build produces `dist/schemas/cdx-chores.schema.json`. The [execution guide](../../guides/codex-execution-configuration.md#editor-schema) covers JSON and JSONC `$schema` references and TOML `#:schema` directives.

After review of `590c242d..a84c5d82`, `d8ae0abd` aligned the schema’s Kelvin-sign handling with the CLI and relaxed the build test to check step order. Review of `dca1fb90..c10de0ed` identified missing coverage for optional sections and settings, added in `aa8fe9fb`. Both reviewers cleared `590c242d..d8ae0abd` and `dca1fb90..aa8fe9fb`.

### Package and CLI verification

The first managed run started with the changes in `f9dd5357` and the second at `c10de0ed`. Each passed 2,842 unit and 2,880 application cases. At `d8ae0abd` and `aa8fe9fb`, 40 focused cases, lint, formatting and repository-scoped type checking passed. The unrestricted type check reported the six baseline playground errors. No installed Codex checks or live requests ran.

A clean macOS build with Node.js 22.23.5 produced the same 9,158-byte schema as Node.js 26.15.0. `npm pack --dry-run --json` included the schema. [Generator tests](../../../test/cli-foundations/configuration/editor-schema.app.test.ts) covered the flag matrix, deterministic output and skipped writes. An injected write failure exited with status 1.

At `d8ae0abd`, 12 packaged Doctor checks without the schema artifact recorded zero file opens or HTTP requests for schema references. At `aa8fe9fb`, eight checks confirmed that Doctor accepted valid inputs, rejected invalid ones and masked metadata.

### Standalone schema verification

At `aa8fe9fb`, the [schema checks](../../researches/research-2026-12-13-unified-cli-configuration.md#standalone-schema-verification) compared generated constraints with CLI behavior across 21 JSON and 21 JSONC examples. They covered empty objects, metadata, mixed-case choices, types, bounds, lists, unknown keys and benchmark conflicts.

At `d8ae0abd`, Taplo 0.10.0 passed nine isolated TOML checks using local schemas. Both `--schema` and a relative `#:schema` directive accepted a valid speed and rejected an unsupported one. Directive checks also covered retention, timeout units, benchmark cases, unknown keys and conflicts.

## Phase 8. Documentation and final verification

At this checkpoint, root help and related guides linked to the [configuration guide](../../guides/cli-configuration.md). The [embedded version simplification](2026-12-14-embedded-version-source-simplification.md) later removed the URL from root help and kept the Doctor command. The [test catalog](../../references/test-suite-case-matrices.md#cli-configuration) covers all ten verification scenarios. Review caught a missing Windows profile override in the installed Codex fixture and guide links that could point to the wrong release. Both reviewers cleared Phase 8 (`26f5e2ee..ed94232f`) and the full implementation (`a0bd1341..ed94232f`) after fixes.

### Regression checks

At `6ae235a1`, 2,842 unit, 2,880 application and 20 isolated Codex cases passed. Model requests stayed on loopback. The managed Pandoc suite exceeded its 30-second limit twice. At `6ddedf52`, all 114 cases from the same six files passed directly in 32.03 seconds.

At `ed94232f`, lint, formatting, 37 focused cases and type checking of 1,552 tracked TypeScript files passed. Seven manual builds verified guide URLs, including trimming padded tags and falling back to `v<version>` for whitespace-only input. The unrestricted type check reported five existing errors outside tracked sources. The package included the CLI, both module formats and the schema. Dependencies and the lockfile were unchanged.

### Packaged CLI

On macOS and Linux, Node.js 22.24.0, 24.24.0 and 26.15.0 passed all three file formats, automatic selection, explicit files, bypass, overrides, Doctor text and JSON, and error recovery at `ed94232f`. On macOS, recorded helper arguments and simulated benchmark trials agreed with Doctor. Four Interactive flows passed on macOS. Linux passed 21 filesystem checks on Node.js 26.15.0. Windows and WSL path checks used simulated inputs.

### Size and startup

The ESM CLI grew from 1,224,415 to 1,284,500 bytes (+4.91%). The [startup spike](../../../scripts/spikes/cli-configuration-limits.mjs) ran four alternating pairs of fresh Node.js 26.15.0 processes on macOS at `ed94232f`. Both modes kept the same 31-byte project JSON file in place. Times include the complete `doctor config --json` report.

| File selection | Median elapsed | Highest peak RSS |
| --- | ---: | ---: |
| Automatic | 174.24 ms | 116,368 KiB |
| `--no-config` | 172.62 ms | 116,192 KiB |

These measurements describe this run. All six file-size and byte-order mark checks passed.

## 2026-12-14 follow-up. Configuration path resolution

### Change

On POSIX systems, `--config link/../prefs.toml` could silently load a local file with the same name. [Configuration paths](../../../src/cli/configuration/paths.ts) now preserve traversal through symlinks for explicit files and automatic discovery roots. Doctor masks explicit paths containing a `..` component as `<external>` and skips ambiguous roots when choosing display aliases.

### Verification

The [loader regression](../../../test/cli-foundations/configuration/loader.app.test.ts) reproduced the wrong selection before the fix. The managed application run started before the final alias refactor and passed 2,882 cases. At `4dfa86e6`, 2,842 unit cases, 23 focused cases, lint, formatting, the build and type checking of 1,552 tracked TypeScript files passed. The unrestricted check still reported five existing errors outside tracked sources.

On macOS and Linux, Node.js 22.24.0, 24.24.0 and 26.15.0 passed packaged Doctor checks for relative and absolute paths, HOME and XDG discovery, and masking in text and JSON. Missing and non-directory components returned exit status 2 without fallback. [Windows path checks](../../../test/cli-foundations/configuration/discovery.unit.test.ts) and WSL environment checks used simulated inputs.

### Review

Both reviews of `39a66921..4dfa86e6` confirmed the correction with no remaining actionable findings.
