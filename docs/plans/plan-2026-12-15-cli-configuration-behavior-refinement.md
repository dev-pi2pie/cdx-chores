---
title: "CLI configuration behavior refinement"
created-date: 2026-12-15
modified-date: 2026-12-15
status: active
agent: codex
---

## Outcome and scope

Let users supplement personal and project preferences with one named file, isolate a Preset when needed and inspect the result in Doctor. Users should be able to predict which settings survive, which benchmark pairs will run and where each value came from.

Extend the [existing configuration implementation](plan-2026-12-13-unified-cli-configuration.md). Keep command-specific syntax and the nine supported benchmark keys. Add only `no-color` and `path-style` to the file schema under `[cli]`. Preserve workflow activation, consent and the existing boundaries between helper and benchmark settings.

## Related Research

- [CLI configuration behavior refinement](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md) defines the settled behavior, [migration guidance](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#compatibility-and-migration) and [verification scenarios](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#verification-scenarios).
- [Unified CLI configuration](../researches/research-2026-12-13-unified-cli-configuration.md#validation-scope) establishes the existing validation scopes.

## Implementation principles

- Work through the phases in their documented dependency order. Treat intermediate changes as internal checkpoints. Release the revised selector behavior, Preset composition, display preferences and reporting together.
- Add, split, reorder or renumber phases when implementation findings warrant it. Update affected dependencies and cross-references. Preserve completed work and its original review evidence by recording how revised phases correspond to earlier checkpoints.
- Keep selector validation, file classification and physical identity separate. Determine discovery mode before any filesystem work. Keep the mode independent of how many files load successfully.
- Use one configuration snapshot per invocation. Carry selection relationships and value sources through resolution so execution and Doctor can explain the same inputs. Apply benchmark flags only to benchmark invocations.
- Verify each rule where it is implemented. Use small isolated fixtures, simulated platform inputs and [Codex test isolation](../guides/testing.md#codex-test-isolation). Use synthetic helpers and benchmarks for application tests. Before launch, verify the fixture executable and temporary homes. Fail the test if isolation cannot be established. Keep installed Codex checks on the loopback provider with temporary homes and sessions. Never send test prompts to a live model provider.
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

- [ ] Cover all [nine benchmark keys](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#configuration-preference-resolution) across all five file roles using separate case and matrix fixtures. Resolve the six scalars independently. Verify positive and negative boolean overrides on either side of the selector. Reject opposing CLI switches and repeated `--runs` even when the selector separates them.
- [ ] Replace reserved comparisons as a whole. Combine Preset and CLI entries in occurrence order, preserving duplicates within the case list or each matrix axis. Verify the Cartesian product of the resolved axes. An invocation comparison replaces the inherited comparison. A speed-only Preset over a Project matrix inherits the model from Codex and preserves Project scalars.
- [ ] Reject cases mixed with either matrix axis and unsafe combined workloads before expansion, prompt loading or Codex startup. Identify all contributing settings and flags. Assert an empty startup trace. Verify that reducing a valid run count can fix an unsafe total while an invalid file value still blocks execution.
- [ ] Run the [research example](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#benchmark-comparisons-and-repeatable-options) through the [simulated benchmark](../../test/codex-benchmark/benchmark-configuration.app.test.ts). Check requested comparisons, actual trial order, retention operations and reported counts. Expect C, A, B, D in each round with four warm-ups and four measured trials. Moving the selector to the end gives C, D, A, B. Selecting the same preferences from an Explicit Project file gives C, D. Separately verify that an unavailable tier is reported without substituting another speed.

## Phase 4. Persistent display preferences

Extend the [shared schema](../../src/configuration-schema.mjs), [runtime validators](../../src/cli/configuration/schema.ts) and [editor schema generator](../../scripts/generate-config-schema.mjs) together. Apply resolved preferences before rendering output.

- [ ] Accept native booleans for `no-color` and normalize `relative` and `absolute` for `path-style` in `[cli]` across TOML, JSONC and JSON. Reject incorrect types, abbreviations and misplaced keys. Keep the [existing editor validation limits](../guides/codex-execution-configuration.md#editor-schema).
- [ ] Verify CLI overrides, omitted switches and explicit file values in direct commands, benchmarks and both Interactive entry points. Preserve palette selection, `NO_COLOR`, runtime styling controls and independent stdout and stderr eligibility.
- [ ] Apply path style only to existing display paths. Confirm file resolution, destinations and configuration masking stay unchanged.
- [ ] Retain all three display settings for unaffected commands after a helper-only error. Suppress effective settings on global or file-wide failure.

## Phase 5. Doctor reporting and configuration diagnostics

### 5.1 Discovery and source reporting

Use [discovery evidence](../../src/cli/doctor/configuration/discovery.ts) and the [configuration report](../../src/cli/doctor/configuration/report.ts) to project the snapshot into text and JSON. Remove the assumption that every shared file belongs to Project.

- [ ] Report all four modes and their descriptive labels. Compare the same named file with and without automatic discovery, including absent automatic files. Distinguish skipped, missing, unavailable and failed selections. Preserve applicable User root and shadowed file information in combined mode.
- [ ] Include `role` on every classified selection. For `state: "shared"`, set `sharedWith` to the final owner's source identifier. Verify all five role labels, direct references despite identical masked labels, shared validation results and one issue per underlying error.
- [ ] Retain a text row for each selected path with sharing notes. Use [display-width-aware fields](../../src/cli/doctor/configuration/output.ts) for descriptions and long labels such as Explicit Project. Check exact fits, narrow terminals, wide characters and redirected output without losing information or changing JSON.

### 5.2 Effective preferences and diagnostics

- [ ] Show the supplying role and section in text. Preserve `source` and `sourceSection` on effective file values in JSON. Check section statuses and the [helper rejection example](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#rejected-helper-preference-with-valid-display-preferences) in both formats.
- [ ] Keep `doctor config` limited to configuration inspection. With the Phase 3 Preset, report two pairs, two warm-ups and six measured trials before benchmark flags. Count recognized speeds without probing availability. Verify unavailable tiers separately during simulated execution.
- [ ] Confirm Doctor summary, details and Interactive inspection agree with the startup snapshot. Preserve masking, exit behavior and the existing local Doctor options.

## Phase 6. Documentation, migration and final verification

- [ ] Update command help, the README, affected configuration, benchmark, execution, environment and display guides, and editor examples. Name the first shipping canary in the migration note. Demonstrate isolation, inherited settings, single-use global options, Preset ordering, conflicts and how to keep comparisons entirely on the CLI.
- [ ] Compare both Doctor invocation forms with the resulting benchmark workload. Reconcile the [test catalog](../references/test-suite-case-matrices.md#current-catalog) and research scenarios with verified behavior.
- [ ] Run `bun run lint`, `bun run format:check`, `bunx tsc --noEmit` and the [managed regression suites](../guides/testing.md#choose-a-suite). Record isolated Codex compatibility results separately from simulated execution.
- [ ] Run `bun run build` and the [built-package checks](../guides/testing.md#source-checks-and-built-package-verification). Exercise the packaged CLI across [supported Node.js lines](../guides/testing.md#platform-requirements-and-verification-coverage) with isolated files in all three formats, both Doctor outputs, representative selector combinations and the generated editor schema. Separate native results from simulated platform coverage.
- [ ] Review the full implementation range, guides, examples, links and metadata. Reconcile the tested revisions, review findings, job record and checklists before marking each document complete under the [documentation policy](../../DOCUMENTATION_POLICY.md).
