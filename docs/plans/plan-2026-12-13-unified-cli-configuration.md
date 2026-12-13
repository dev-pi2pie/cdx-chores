---
title: "Unified CLI configuration and Doctor inspection"
created-date: 2026-12-13
status: draft
agent: codex
---

## Outcome and scope

Let users open Interactive with their usual preferences, override individual settings in a project or on the command line, and inspect which source supplied each value. Support the same versionless TOML, JSONC and JSON settings in user, project and explicitly selected files. Keep Interactive, direct helpers and benchmark comparisons independent.

## Related Research

- [Unified CLI configuration and Doctor diagnostics](../researches/research-2026-12-13-unified-cli-configuration.md) defines the supported behavior and [verification scenarios](../researches/research-2026-12-13-unified-cli-configuration.md#verification-scenarios) for all eight phases.
- The [internal parsing API](../researches/research-2026-12-13-internal-structured-data-parsing.md) preserves numeric token kinds, definition locations and file-level diagnostics.

## Prerequisite

Start this plan only after the [structured parsing plan](plan-2026-12-13-internal-structured-data-parsing.md#implementation-order-and-ownership) is complete. Reference its verified revision, conformance results and limits in the CLI job record. This plan owns file handling, preference validation, command behavior and Doctor presentation.

## Implementation principles

- Share option definitions and validators across formats and the CLI. Keep file settings out of Commander defaults so only explicit arguments count as CLI overrides.
- Resolve one snapshot per invocation. Use it for execution, diagnostics and Interactive Doctor, including the source of each setting and errors in unrelated sections.
- Keep environment controls and Codex's own configuration independent. Preserve activation, consent and cleanup safeguards. Update affected help and guides as each behavior becomes available.
- Treat Phases 4–7 as internal integration checkpoints. Ship file-based configuration only after the helper and benchmark checks confirm that execution honors the settings Doctor reports for the same inputs.

## Unified job record

When Phase 1 begins, mark this plan `active` and create one `docs/plans/jobs/YYYY-MM-DD-unified-cli-configuration.md` with the actual UTC start date and `in-progress` status. Link the record, plan and research in both directions. Use the same record through Phase 8.

For each phase, record the changes and decisions, tested revision, checks and results, exact reviewed `base..tip` range, findings and remaining limits. Use eight-character commit IDs. Verify and review each phase before checking it off. If fixes move the tip, rerun affected checks and review the widened range. Distinguish later evidence updates from the revision tested.

## Phase 1. Configuration schema and value normalization

- [ ] Map the [flag support matrix](../researches/research-2026-12-13-unified-cli-configuration.md#flag-support-matrix) to canonical sections, value types and repetition rules. Separate scalar helper options, benchmark lists and invocation-only controls. Reject unknown keys, including a root `version`. For file-based `runs`, require an integer token and a positive safe value. Preserve decimal-only CLI syntax.
- [ ] Share [normalization](../researches/research-2026-12-13-unified-cli-configuration.md#value-normalization-policy) for theme, speed, reasoning effort and retention. Preserve IDs and paths. Split benchmark cases at the last `=` and accept `inherit` only for a case's speed. Replace the lowercase-only effort rule in the [execution guide](../guides/codex-execution-configuration.md).
- [ ] Accept mixed-case `ms`, `s` and `m` in the [shared timeout parser](../../src/cli/options/codex-timeout.ts), including both rename analyzer flags. Update the [duration guide](../guides/codex-timeouts-retries-and-recovery.md#duration-syntax) and [parser tests](../../test/cli-foundations/options/codex-timeout.unit.test.ts).
- [ ] Verify accepted and rejected CLI inputs against the installed SDK types, existing timeout limits and analyzer overrides. Check that legacy numeric flags and unrelated duration parsers retain their behavior.

## Phase 2. File discovery and parsing

- [ ] Implement [platform discovery](../researches/research-2026-12-13-unified-cli-configuration.md#user-directory-priority) using Node's runtime platform. Select at most one user file and one working-directory file. Apply directory priority before extension priority and read overlapping selections once.
- [ ] Support explicit and disabled modes without probing automatic candidates. Preserve discovery evidence and [aliased paths](../researches/research-2026-12-13-unified-cli-configuration.md#explain-discovery-and-effective-settings) for diagnostics. If an error prevents selecting or reading the winning file, stop that search without fallback. Ignore errors probing shadowed candidates. Keep other readable sources available to Doctor.
- [ ] Read only [regular file targets](../researches/research-2026-12-13-unified-cli-configuration.md#unavailable-roots-and-inspection-errors). Enforce the [recommended file size limit](plan-2026-12-13-internal-structured-data-parsing.md#phase-7-resource-limits-compatibility-and-completion) with bounded reads. Count original bytes including the BOM and read at most one extra byte to detect overflow. Use the shared decoder once, then pass its text and the filename format to the private parser. Retain kinds, spans and diagnostics for validation and Doctor.
- [ ] Exercise synthetic Unix, Windows and WSL roots, XDG replacement, missing and inaccessible paths, shadowed files and explicit path failures. Test just below, at and above the byte cap with and without a BOM. Check format selection and path masking. Verify that a selected directory or named pipe with no writer fails promptly without fallback, using a time-bounded test where supported.

## Phase 3. Preference resolution and validation

- [ ] Validate each selected file independently. Apply [validation scope](../researches/research-2026-12-13-unified-cli-configuration.md#validation-scope) to file, global, parent and command errors, including aliases. File-wide and global failures suppress all effective settings. Namespace and command errors leave unrelated sections usable. Retain all issues for inspection.
- [ ] Resolve [source priority](../researches/research-2026-12-13-unified-cli-configuration.md#source-priority) per setting. Preserve explicit `false`, omitted keys, inherited values and the winning source even when normalized values match.
- [ ] Resolve the benchmark comparison as one selection. Reject conflicts within each source and replace the entire comparison across sources. Calculate [workload counts](../researches/research-2026-12-13-unified-cli-configuration.md#benchmark-workload-counts) after valid overrides without expanding pairs.
- [ ] Test the resolver independently of Commander and terminal output. Verify that duplicate definitions block the file while a valid float or date in `runs` invalidates only `codex-bench`. Cover malformed namespaces and leaves, invalid lower-priority files, duplicate cases and unsafe products and sums. Verify a smaller override can repair an unsafe total while a malformed input still fails.

## Phase 4. CLI startup and global options

- [ ] Integrate `--config <path>` and `--no-config` into [CLI startup](../../src/command.ts). Reject conflicting modes and repeated `--config`. Protect flag-like option values and tokens after `--`.
- [ ] Use the same resolution path for bare TTY startup and explicit `interactive`. Apply [theme precedence](../researches/research-2026-12-13-unified-cli-configuration.md#color-theme-resolution) before palette detection. Preserve per-stream color suppression and the non-TTY startup diagnostic.
- [ ] When configuration blocks a command, write a concise diagnostic to stderr and exit 2 before work begins. Keep help, version, standalone Doctor and `--no-config` usable with broken automatic files.
- [ ] Exercise all three file modes through the built Node CLI and verify that `auto` can replace a fixed theme and fall back to Dark. Compare the startup snapshots from both Interactive entry points and check explicit preference overrides there. Verify helper execution in Phase 6.

## Phase 5. Doctor configuration inspection

- [ ] Add [`doctor config`](../researches/research-2026-12-13-unified-cli-configuration.md#doctor-configuration-inspection) with only `--json` and `--help` as local options. Reject positional targets and misplaced options. Serve help without discovery.
- [ ] Report the package version, applicable platform roots, selected sources, effective settings, workload estimates and corrective actions. Distinguish [overall health and section validity](../researches/research-2026-12-13-unified-cli-configuration.md#separate-overall-health-from-section-validity). Count each issue once.
- [ ] Extend general Doctor summary, details and JSON while preserving existing fields and exit behavior. Add an Interactive Configuration view that reads the startup snapshot and returns to the menu.
- [ ] Compare text and JSON locations with the shared lookup for option errors and both sites of a definition conflict. Show decoding failures without invented positions. Mask paths even with `--absolute` and omit raw tokens and exception text. Verify one JSON document on stdout with `--json` and exit 0 for healthy configuration or 2 for errors.
- [ ] Confirm that neither `doctor config` nor the Interactive Configuration view writes files, runs dependency checks or workflows, starts Codex or contacts providers. Preserve the existing dependency checks in general Doctor.

## Phase 6. Interactive and direct Codex Helpers

- [ ] Apply `[interactive]` throughout the [menu session](../../src/cli/interactive/session.ts). Use each [direct helper section](../researches/research-2026-12-13-unified-cli-configuration.md#flag-support-matrix) only for its command and aliases. Preserve helper selection and request consent.
- [ ] Compare standalone `doctor config` with direct helpers and aliases using identical file settings. Check direct CLI overrides through execution separately. For bare and explicit Interactive startup, compare helper execution with the Configuration snapshot in the menu, including explicit startup overrides.
- [ ] Capture model, provider, speed and effort at the [SDK boundary](../../test/codex-adapters/direct/execution-transport.app.test.ts), including inheritance, default `low` and tier mapping. Verify per-attempt timeouts and retention in the resulting workflow.
- [ ] Show the [dedicated retention line](../researches/research-2026-12-13-unified-cli-configuration.md#session-retention-presentation) once after helper selection and before separate request consent or execution. Keep direct command output unchanged. Document project provider and deletion risks in the [execution guide](../guides/codex-execution-configuration.md).
- [ ] Test skipped assistance, declined consent, retries and all three modes using synthetic sessions. Check mode and source at exact fit, one column less, wrapping and unknown width in both palettes and plain output.

## Phase 7. Codex benchmark integration

- [ ] Apply [comparison replacement](../researches/research-2026-12-13-unified-cli-configuration.md#benchmark-selection-compatibility) to the [benchmark command](../../src/cli/commands/codex-bench.ts). Resolve other preferences independently. Add `--no-compact` and `--no-show-token-usage` and reject conflicting boolean flags.
- [ ] Use the same checked counts for Doctor, execution and [progress](../../src/cli/codex-bench/progress.ts). Verify unsafe workloads exit 2 before prompt reads, expansion or Codex startup, including with `--json` and redirected stderr.
- [ ] Show retention once below the human workload summary on stderr. Preserve JSON output, cleanup safeguards and failure reporting. Document project workload, provider and retention risks in the [benchmark guide](../guides/codex-benchmark.md).
- [ ] Compare Doctor estimates with generated synthetic trials using identical file settings for matrices, ordered duplicates and missing axes. Test single-axis CLI overrides through `codex-bench` separately. Verify inherited reasoning, advertised tiers, unavailable speeds, boolean overrides and JSON priority over compact output.

## Phase 8. Documentation and final verification

- [ ] Publish a unified configuration guide with examples for discovery, overrides, inspection and recovery. Connect it to CLI help, Doctor usage, [environment controls](../guides/environment-variables.md), [terminal color](../guides/cli-output-and-color.md), execution, timeout and benchmark guides. Show how to inspect unfamiliar projects, force `keep` or bypass files.
- [ ] Reconcile the [test catalog](../references/test-suite-case-matrices.md#current-catalog) with the research scenarios. Run `bun run lint`, `bun run format:check`, `bunx tsc --noEmit` and the [managed regression suites](../guides/testing.md#choose-a-suite).
- [ ] Rebuild with `bun run build`. On each [supported Node.js line](../guides/testing.md#platform-requirements-and-verification-coverage), exercise `node dist/esm/bin.mjs` with isolated files in all three formats, both Doctor outputs and synthetic workloads. Record exact versions and distinguish simulated platforms from native checks. Compare bundle size with the pre-integration build and measure startup with and without configuration loading. Confirm the dependency graph is unchanged.
- [ ] Review help, examples, links, metadata and the full implementation range against recorded behavior. Resolve findings and reconcile the checklists and evidence before marking the plan, research and job record complete under the [documentation policy](../../DOCUMENTATION_POLICY.md).
