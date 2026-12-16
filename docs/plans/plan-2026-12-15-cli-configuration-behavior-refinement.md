---
title: "CLI configuration behavior refinement"
created-date: 2026-12-15
modified-date: 2026-12-15
status: completed
agent: codex
---

## Outcome and scope

Let users supplement personal and project preferences with one named file, isolate a Preset when needed and inspect the result in Doctor. Users should be able to predict which settings survive, which benchmark pairs will run and where each value came from.

Extend the [existing configuration implementation](plan-2026-12-13-unified-cli-configuration.md). Keep command-specific syntax and the nine supported benchmark keys. Add only `no-color` and `path-style` to the file schema under `[cli]`. Preserve workflow activation, consent and the existing boundaries between helper and benchmark settings.

## Related Research

- [CLI configuration behavior refinement](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md) defines the settled behavior, [migration guidance](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#compatibility-and-migration) and [verification scenarios](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#verification-scenarios).
- [Unified CLI configuration](../researches/research-2026-12-13-unified-cli-configuration.md#validation-scope) establishes the existing validation scopes.
- [Managed test scheduling and results](../researches/research-2026-09-05-multi-test-commands.md#scheduling-and-results) defines the fresh JUnit report requirement for Phase 5.3.

## Implementation principles

- Work through the phases in their documented dependency order. Treat intermediate changes as internal checkpoints. Release the revised selector behavior, Preset composition, display preferences and reporting together.
- Add, split, reorder or renumber phases when implementation findings warrant it. Update affected dependencies and cross-references. Preserve completed work and its original review evidence by recording how revised phases correspond to earlier checkpoints.
- Keep selector validation, file classification and physical identity separate. Determine discovery mode before any filesystem work. Keep the mode independent of how many files load successfully.
- Use one configuration snapshot per invocation. Carry selection relationships and value sources through resolution so execution and Doctor can explain the same inputs. Apply benchmark flags only to benchmark invocations.
- Verify each rule where it is implemented. Use small isolated fixtures and simulated platform inputs. Apply [Codex test isolation](../guides/testing.md#codex-test-isolation) from the first run of every regression test, including focused runs during development. For application tests, inject synthetic runners or verify the fixture executable and temporary homes before launch. Block unexpected Codex launches before spawning a process and fail the test if isolation cannot be established. Keep installed Codex checks on the loopback provider with temporary homes and sessions. Never send test prompts to a live model provider.
- Verify filesystem behavior with isolated native fixtures on macOS and Linux. Exercise Windows discovery with simulated inputs where native execution is unavailable. Record platform coverage, tested revisions and limitations in the implementation record.

## Compatibility and migration

Before this revision, `--config FILE` bypassed automatic discovery. Starting with Phase 2.2, it supplements User and Project settings. Use `--no-auto-config --config FILE` to load only the named file. A named file can inherit a different provider, workload or session retention policy, including permanent deletion of newly created sessions. An isolated file always acts as a Preset, even at a reserved path.

Preserve the existing `automatic`, `explicit` and `disabled` mode meanings. Document the new `combined` value, skipped automatic sources in isolated reports and the additional source metadata. Existing effective preference objects retain their source and section fields.

## Unified job record

Use the [implementation record](jobs/2026-12-15-cli-configuration-behavior-refinement.md) for all phases and subsequent adjustments to this plan. Keep the previous implementation record intact.

For each phase, record the changes, tested revision, commands, results, limitations and exact reviewed `base..tip` range using eight-character commit IDs. Run targeted checks before the implementation checkpoint and review that range before checking off the corresponding outcomes. If fixes move the tip, rerun affected checks and review the widened range. Distinguish later documentation updates from the revision tested.

## Phase 1. Global option parsing and selector resolution

Use [argument normalization](../../src/cli/program/argv.ts) and [CLI startup](../../src/command.ts) to validate selectors before discovery. Retain explicit display overrides separately from runtime defaults. Preserve the position of `--config` relative to repeatable benchmark arguments before removing global options.

- [x] Resolve all eight [selector combinations](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#file-selectors) to the four [discovery modes](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#discovery-modes) or a usage error. Reject missing paths, conflicts and duplicate logical options before file access, including both orders of `--abs` and `--absolute`.
- [x] Accept global options around complete local options and nested command names. Exercise all documented Doctor placements and both `--config` spellings. Keep `doctor --json config` and `--runs 1 codex-bench` invalid.
- [x] Preserve current handling of flag-shaped local values, the positional tail after `--` and discovery-free help and version requests. Verify `--no-auto-config` follows `--no-config` in local value positions.
- [x] Show that moving the selector before, between or after CLI list entries preserves enough ordering information to insert the Preset exactly once in Phase 3.

See [Phase 1 verification and review](jobs/2026-12-15-cli-configuration-behavior-refinement.md#phase-1-global-option-parsing-and-selector-resolution) for the temporary loading behavior before [combined loading](jobs/2026-12-15-cli-configuration-behavior-refinement.md#22-shared-physical-files).

## Phase 2. Configuration discovery, file roles and identity

### 2.1 Discovery and classification

Update [path selection](../../src/cli/configuration/paths.ts) and [discovery](../../src/cli/configuration/discovery.ts) to handle automatic searches and the named file independently. Record the source, role and state for the reporting contract in Phase 5.

- [x] Select at most one automatic User file, one automatic Project file and one named file, including a shadowed candidate. Skipped scopes receive no probes. An unsuccessful search or failed named selection leaves the requested mode unchanged.
- [x] Classify the [five roles](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#source-attribution-and-shared-selections) using the requested filename and effective containing directory. Verify User roots, XDG overrides and fallbacks on Unix and Windows, Project priority in an overlapping directory, directory aliases and POSIX symlink traversal before `..`.
- [x] Verify a custom final filename remains a Preset across links. With automatic discovery disabled, even a reserved filename selects a Preset.

### 2.2 Shared physical files

Generalize the [loader](../../src/cli/configuration/loader.ts) beyond the current User and Project pair. Compare opened file identities and keep bounded reads, regular-file checks, handle cleanup and masked diagnostic paths.

- [x] Apply distinct files independently, even with identical contents. Read, parse and validate each shared file once. Test matching paths, symbolic links, hard links and three-way overlap.
- [x] Choose the explicit selection first, then Project, then User. Each shared selection references the final owner directly. Never promote a shadowed candidate to fill a shared slot.
- [x] Report one file-wide issue for conflicting formats on a shared file, skip parsing it and continue inspecting other selected files. Preserve evidence for failed selections.

## Phase 3. Preference resolution and Preset composition

### 3.1 General preference resolution

Use the selected roles in [validation](../../src/cli/configuration/validation.ts), [resolution](../../src/cli/configuration/resolution.ts) and [startup integration](../../src/cli/program/configuration.ts).

- [x] Validate every distinct loaded file independently. Overridden errors retain their scope. Apply defaults only after resolving omissions, explicit `false` and individual CLI overrides.
- [x] Verify scalar priority across CLI, named file, Project and User. Preserve same-file Interactive overrides, direct helper behavior and independent benchmark settings. Use isolated synthetic execution to verify provider and session-retention inheritance with and without automatic discovery.

### 3.2 Benchmark composition and execution

Pass the resolved comparison to the [benchmark command](../../src/cli/commands/codex-bench.ts). Use the same ordered entries for [workload counts](../../src/cli/configuration/workload.ts), scheduling and diagnostics.

- [x] Cover all [nine benchmark keys](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#configuration-preference-resolution) across all five file roles using separate case and matrix fixtures. Resolve the six scalars independently. Verify positive and negative boolean overrides on either side of the selector. Reject opposing CLI switches and repeated `--runs` even when the selector separates them.
- [x] Replace reserved comparisons as a whole. Combine Preset and CLI entries in occurrence order, preserving duplicates within the case list or each matrix axis. Verify the Cartesian product of the resolved axes. An invocation comparison replaces the inherited comparison. A speed-only Preset over a Project matrix inherits the model from Codex and preserves Project scalars.
- [x] Reject cases mixed with either matrix axis and unsafe combined workloads before expansion, prompt loading or Codex startup. Identify all contributing settings and flags. Assert an empty startup trace. Verify that reducing a valid run count can fix an unsafe total while an invalid file value still blocks execution.
- [x] Run the [research example](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#benchmark-comparisons-and-repeatable-options) through the [simulated benchmark](../../test/codex-benchmark/benchmark-composition.app.test.ts). Check requested comparisons, actual trial order, retention operations and reported counts. Expect C, A, B, D in each round with four warm-ups and four measured trials. Moving the selector to the end gives C, D, A, B. Selecting the same preferences from an Explicit Project file gives C, D. Separately verify that an unavailable tier is reported without substituting another speed.

## Phase 4. Persistent display preferences

Extend the [shared schema](../../src/configuration-schema.mjs), [runtime validators](../../src/cli/configuration/schema.ts) and [editor schema generator](../../scripts/generate-config-schema.mjs) together. Apply resolved preferences before rendering output.

- [x] Accept native booleans for `no-color` and normalize `relative` and `absolute` for `path-style` in `[cli]` across TOML, JSONC and JSON. Reject incorrect types, abbreviations and misplaced keys. Keep the [existing editor validation limits](../guides/codex-execution-configuration.md#editor-schema).
- [x] Verify CLI overrides, omitted switches and explicit file values in direct commands, benchmarks and both Interactive entry points. Preserve palette selection, `NO_COLOR`, runtime styling controls and independent stdout and stderr eligibility.
- [x] Apply path style only to existing display paths. Confirm file resolution, destinations and configuration masking stay unchanged.
- [x] Retain all three display settings for unaffected commands after a helper-only error. Suppress effective settings on global or file-wide failure.

## Phase 5. Doctor reporting and configuration diagnostics

### 5.1 Discovery and source reporting

Render Doctor text and JSON from the startup snapshot. Use the recorded [discovery evidence](../../src/cli/doctor/configuration/discovery.ts) and [configuration report](../../src/cli/doctor/configuration/report.ts) without repeating discovery, file classification or preference resolution.

- [x] Verify the JSON identifiers and text labels for all four [discovery modes](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#discovery-modes). Compare the same named file with and without automatic discovery, including when both automatic files are absent. Reserve `skipped` for searches disabled by selectors, `unavailable` for a requested search with no usable root and `missing` for a search that found no file. Distinguish these outcomes from inaccessible or failed selections. Preserve the requested mode in every case, including shared files. Preserve applicable User root and shadowed file information in combined mode.
- [x] Verify all five [source roles](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#source-attribution-and-shared-selections) and their text labels. Include `role` on every classified selection and omit it from unclassified sources. Only entries with `state: "shared"` carry `sharedWith`. Point directly to the final owner's `source` even when masked labels are identical. Keep a text row for every selected path and name the supplying role in sharing notes. Shared entries reflect the owner's validation result. Report each underlying issue once.
- [x] Measure [visible field widths](../../src/cli/doctor/configuration/output.ts) before styling. Keep complete fields together when they fit. Move discovery explanations or sharing notes to continuation lines before stacking and wrapping fields. Test exact fits and widths one column short. Cover narrow terminals, long labels such as Explicit Project, wide characters, escaped controls and redirected output. Preserve all content and keep JSON independent of terminal width.

### 5.2 Effective preferences and diagnostics

Use the same startup snapshot to explain effective preferences and configuration issues across Doctor views. Keep configuration inspection independent of general dependency checks and benchmark execution.

- [x] Show the supplying file role and section in text. Preserve `source` and `sourceSection` on effective file values in JSON, even when different sections supply equal values. Verify `valid`, `invalid` and `blocked` outcomes in both formats. In the [helper rejection example](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#rejected-helper-preference-with-valid-display-preferences), retain only the three display preferences and their sources under `[cli]`. Suppress all effective settings after a global or file-wide failure.
- [x] Verify that `doctor config` counts the workload from resolved file preferences and defaults alone. With the [Phase 3 Preset](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#benchmark-comparisons-and-repeatable-options), verify two pairs, two warm-ups, six measured trials and eight total trials. For the separate [unavailable Ultrafast example](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#recognized-speed-unavailable-for-the-selected-model), confirm Doctor marks `[codex-bench]` `valid` and counts both pairs without probing availability. Run the same fixture through the synthetic benchmark. Verify it runs `model-a=fast` and reports `model-b=ultrafast` as `unavailable` without substitution.
- [x] Compare configuration health, discovery evidence and diagnostics wherever they appear in Doctor summary, details, JSON and dedicated configuration views. Assert that both `doctor config` and Interactive Configuration skip general dependency probes and leave the Codex startup trace empty. Change a selected file after startup and confirm Interactive still reports the original snapshot. Preserve path masking and exit behavior. Keep `--json` and `--help` as the only local options for `doctor config`. Reject workflow flags and `doctor --json config`.

### 5.3 Managed test report freshness and reliability

Resolve the intermittent rejection of immediate JUnit writes by the in-process scheduling and shutdown fixtures exercised during [Phase 5.2 verification](jobs/2026-12-15-cli-configuration-behavior-refinement.md#52-effective-preferences-and-diagnostics). Preserve the freshness check for external Bun reports, which lack the fixture writer’s creation evidence. Keep CLI and Doctor behavior unchanged. Investigate other failures, including video export timing, separately unless evidence connects them to report freshness.

- [x] Investigate rapid writes on Linux ARM64. Measure the difference between the [report ticket](../../scripts/testing/reports/report-storage.ts) timestamp and the new file’s `mtimeMs`. Turn the observed discrepancy into a deterministic regression test in the regular suite. Show that the original reader rejects the fresh report and the corrected reader accepts it. Cover the current one-millisecond cutoff and both sides of it. Distinguish simulated Windows timestamp inputs from native filesystem results.
- [x] Implement and justify a deterministic freshness check. Compare timestamp tolerance, a reference timestamp on the same filesystem and evidence of creation during the current invocation. Test the chosen boundary and both sides of it. Keep the [existing stale-report test](../../test/test-runner/report-storage.app.test.ts). After ticket creation, deliberately backdate a report to just beyond the original one-millisecond allowance and verify rejection. If proposing a wider window, place this case inside it.
- [x] Develop and verify the fix on Linux ARM64 first. Meet all four Phase 5.3 targets below on one revision. Only then confirm that revision on macOS with one focused run covering [report storage](../../test/test-runner/report-storage.app.test.ts), [managed scheduling](../../test/test-runner/runner.app.test.ts) and [shutdown cleanup](../../test/codex-benchmark/shared-shutdown-cleanup.app.test.ts). Leave full macOS suites to Phase 6.
  - Pass 10 consecutive rapid cycles. In each cycle, call `prepareReport` on an absent owned path, immediately write a new report and validate it against that cycle’s ticket.
  - Pass three consecutive focused runs, each covering managed scheduling and shutdown cleanup.
  - Run the full `bun run test:unit` suite once and confirm it passes.
  - Run the full `bun run test:integration:app` suite once and confirm it passes.

Document any interval in which timestamps alone cannot distinguish a fresh write from a backdated report. Use independent evidence to distinguish them. If that is infeasible, revisit the design before widening the window. Preserve rejection of pre-existing, missing, empty, oversized, linked, non-regular, replaced and unstable reports. Retain ownership, JUnit structure and selected test validation.

An external report can still be rejected if its modification time trails the pre-launch ticket by more than one millisecond. Verify external reporting through the managed suites in Phase 6. If a fresh external report is rejected, investigate it before signing off on those results.

Keep the deterministic regression and boundary cases in routine tests. The repetition counts apply only to Phase 5.3 verification. Longer stress runs are optional diagnostics. Record failures and their causes where known. Isolated reruns cannot substitute for full passes. Do not mask failures with retries, sleeps, weaker assertions or longer unrelated timeouts. Review both the Phase 5.3 changes and the cumulative Phase 5 range before marking these outcomes complete.

### 5.4 Pandoc managed suite execution reliability

Investigate the [reported macOS timeout](jobs/2026-12-15-cli-configuration-behavior-refinement.md#54-pandoc-managed-suite-execution-reliability) before Phase 6. Use Linux ARM64 for primary development, profiling and iteration. Use macOS to establish the baseline and confirm reliability on the affected platform. Reduce redundant work before reassessing the [30-second Pandoc execution limit](../../scripts/testing/suites/suite-policy.ts). Keep existing Application cases and the separate 420-second limit unchanged. Add one [synthetic Application regression](../../test/markdown-pdf/direct/pandoc-support.app.test.ts) to verify probe reuse without requiring an installed Pandoc.

- [x] Establish the macOS baseline with `bun run test:integration:pandoc`. If the deadline cuts a run short, measure the full workload separately with direct Bun execution. Profile the six test files on Linux ARM64 before making changes. Record per-file times, subprocess counts and time spent on version checks, conversions, process observation and cleanup. Record Bun and Pandoc versions, separate [managed preflight](../../scripts/testing/execution/prerequisite-probe.ts) from suite execution and keep measurements separate by platform and execution mode.
- [x] Review the [per-fixture version probe](../../test/markdown-pdf/pandoc-support.ts), repeated setup and overlapping [rendering](../../test/markdown-pdf/actions/rendering/ast-render-fixtures.ts) and [title](../../test/markdown-pdf/direct/ast-title-fixtures.ts) checks. Preserve standalone execution, explicit prerequisite failures, version-specific expectations and fixture isolation. Account for all 114 baseline cases and the scenarios inside loops. Pandoc and overall test counts may decrease when coverage is demonstrably redundant. For each case removed, consolidated or moved, record why and identify the surviving tests that cover its assertions. Keep distinct failures individually diagnosable and retain real Pandoc conversions wherever reader or writer behavior matters.

  Evaluate the optimization using execution costs and preserved behavior. A lower test count alone does not demonstrate improvement. Repeat the Linux ARM64 profile with equivalent scenario coverage, the same tool versions and the same execution mode. Exclude dependency preparation from both measurements, match cache conditions and distinguish first-run effects from repeatable improvements. Report changes in subprocess counts and total elapsed time. Demonstrate less redundant work, such as fewer version probes or less setup time, even if both runs finish within 30 seconds.
- [x] Use comparable managed macOS runs to assess the effect of optimization. A timed-out baseline gives only a lower bound on the time needed to finish. Only quantify a speedup when both managed runs complete under the same conditions. Record the slowest completed verification run and remaining time under the proposed limit. Justify keeping or changing the Pandoc budget from the measurements. Treat 20–24 seconds under the current limit as a provisional target only.
- [x] Run affected focused tests and pass `bun run test:integration:pandoc` once on Linux ARM64. Then confirm the same revision on macOS with the affected focused tests and three consecutive managed Pandoc passes. Verify cancellation, process ownership and fixture export on success and failure. Confirm that cancellation remains visible when a required output is missing. Check [cleanup and retention](../guides/testing.md#progress-results-and-cancellation) after each run. Once shutdown and ownership are verified, remove test-owned temporary artifacts and preserve outputs requested with `--keep-results`. Preserve diagnostic evidence when cleanup remains unresolved. Confirm that later runs neither depend on nor modify earlier artifacts. Record failed attempts separately and preserve assertions without automatic retries.

Review the Phase 5.4 and cumulative Phase 5 ranges before marking these outcomes complete. Reserve the full `bun run test:all` check for Phase 6.

## Phase 6. Documentation, migration and final verification

The [final verification record](jobs/2026-12-15-cli-configuration-behavior-refinement.md#phase-6-documentation-migration-and-final-verification) covers the tested revisions, package checks, review ranges and remaining environment limitations.

- [x] Update command help, the README, affected configuration, benchmark, execution, environment and display guides, and editor examples. Name the first shipping canary in the migration note. Demonstrate isolation, inherited settings, single-use global options, Preset ordering, conflicts and how to keep comparisons entirely on the CLI.
- [x] Compare both Doctor invocation forms with the resulting benchmark workload. Reconcile the [test catalog](../references/test-suite-case-matrices.md#current-catalog) and research scenarios with verified behavior.
- [x] Run `bun run lint`, `bun run format:check`, `bunx tsc --noEmit` and the [managed regression suites](../guides/testing.md#choose-a-suite). Record isolated Codex compatibility results separately from simulated execution.
- [x] Run `bun run build` and the [built-package checks](../guides/testing.md#source-checks-and-built-package-verification). Exercise the packaged CLI across [supported Node.js lines](../guides/testing.md#platform-requirements-and-verification-coverage) with isolated files in all three formats, both Doctor outputs, representative selector combinations and the generated editor schema. Separate native results from simulated platform coverage.
- [x] Review the full implementation range, guides, examples, links and metadata. Reconcile the tested revisions, review findings, job record and checklists before marking each document complete under the [documentation policy](../../DOCUMENTATION_POLICY.md).
