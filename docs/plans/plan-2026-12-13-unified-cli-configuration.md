---
title: "Unified CLI configuration and Doctor inspection"
created-date: 2026-12-13
status: active
agent: codex
---

## Outcome and scope

Let users open Interactive with their usual preferences, override individual settings in a project or on the command line, and inspect which source supplied each value. Support the same versionless TOML, JSONC and JSON settings in user, project and explicitly selected files. Keep Interactive, direct helpers and benchmark comparisons independent.

## Related Research

- [Unified CLI configuration and Doctor diagnostics](../researches/research-2026-12-13-unified-cli-configuration.md) defines the supported behavior and [verification scenarios](../researches/research-2026-12-13-unified-cli-configuration.md#verification-scenarios) for all eight phases.
- The [internal parsing API](../researches/research-2026-12-13-internal-structured-data-parsing.md) preserves numeric token kinds, definition locations and file-level diagnostics.

## Prerequisite

The [structured parsing plan](plan-2026-12-13-internal-structured-data-parsing.md#implementation-order-and-ownership) is complete. Use the [private API](../../src/structured-data/index.ts) verified at `c60e632c` with the [handoff defaults](jobs/2026-12-13-internal-structured-data-parsing.md#cli-handoff) of 32 container levels, 65,536 nodes and 256 characters per numeric token. Keep the dependency graph unchanged. The CLI owns file discovery, bounded reads, preference validation, command behavior and Doctor presentation.

## Implementation principles

- Share option definitions and validators across formats and the CLI. Keep file settings out of Commander defaults so only explicit arguments count as CLI overrides.
- Resolve one snapshot per invocation. Use it for execution, diagnostics and Interactive Doctor, including the source of each setting and errors in unrelated sections.
- Keep environment controls and Codex's own configuration independent. Preserve activation, consent and cleanup safeguards. Update affected help and guides as each behavior becomes available.
- Treat Phases 4–7 as internal integration checkpoints. Ship file-based configuration only after the helper and benchmark checks confirm that execution honors the settings Doctor reports for the same inputs.
- Test each rule where it is implemented. Use small fixtures, injected limits and synthetic counts in routine tests. Cover integration with representative cases instead of repeating every combination of format, platform and source.
- Follow [Codex test isolation](../guides/testing.md#codex-test-isolation) throughout verification. Use synthetic sessions for helper and benchmark execution in Phases 6 and 7. Reserve installed Codex compatibility checks for Phase 8. Never send prompts to live model providers or use personal credentials or sessions.
- Keep verification on the command line. Exclude Computer Use and GUI automation. Simulate platform inputs for path and naming rules, and run native filesystem checks on the available host. No virtual machines or remote hosts are required.
- Reserve full-size configuration inputs, peak memory measurements and startup timing for opt-in scripts under `scripts/spikes/`. Keep these workloads out of managed suites and CI. Reuse the configuration spike for large resolution or diagnostic workloads only when needed.

## Unified job record

The [implementation record](jobs/2026-12-13-unified-cli-configuration.md) tracks all eight phases, including the parser handoff, verification and reviews.

For each phase, record the changes and decisions, tested revision, checks and results, exact reviewed `base..tip` range, findings and remaining limits. Use eight-character commit IDs. Verify and review each phase before checking it off. If fixes move the tip, rerun affected checks and review the widened range. Distinguish later evidence updates from the revision tested.

## Phase 1. Configuration schema and value normalization

- [x] Map the [flag support matrix](../researches/research-2026-12-13-unified-cli-configuration.md#flag-support-matrix) to canonical sections, value types and repetition rules. Separate scalar helper options, nonempty benchmark lists and invocation-only controls.
- [x] Validate configuration keys using own-key lookup. Reject unknown keys, including a root `version` and names inherited by ordinary JavaScript objects. Cover inherited names in one regression test following the [DOCX validation tests](../../test/document-rename/docx-resource.unit.test.ts). The [JSON parser tests](../../test/structured-data/json.unit.test.ts) already verify that literal keys survive parsing.
- [x] Use [parser value kinds](../researches/research-2026-12-13-internal-structured-data-parsing.md#internal-api) to distinguish objects from tagged floats and temporal values. For file-based `runs`, accept [native integer tokens](../researches/research-2026-12-13-internal-structured-data-parsing.md#strict-integer-tokens) only in the positive safe range. Reject out-of-range `bigint` values before conversion. Preserve decimal-only CLI syntax.
- [x] Share [normalization](../researches/research-2026-12-13-unified-cli-configuration.md#value-normalization-policy) at CLI and file input boundaries. Canonicalize theme, speed, reasoning effort and retention only when supplied. Preserve omissions, identifier case and paths. Split benchmark cases at the last `=` and accept `inherit` only for a case's speed. Keep internal execution contracts unchanged. Replace the lowercase-only effort rule in the [execution guide](../guides/codex-execution-configuration.md).
- [x] Accept mixed-case `ms`, `s` and `m` in the [shared timeout parser](../../src/cli/options/codex-timeout.ts), including both rename analyzer flags. Update the [duration guide](../guides/codex-timeouts-retries-and-recovery.md#duration-syntax) and [parser tests](../../test/cli-foundations/options/codex-timeout.unit.test.ts).
- [x] Test schema and normalization rules at the shared validators. Use small TOML, JSONC and JSON examples to check how configuration consumes parsed values. Leave grammar and token classification to the [parser tests](../../test/structured-data/).
- [x] Verify accepted and rejected CLI inputs against the installed SDK types, existing timeout limits and analyzer overrides. Check that legacy numeric flags and unrelated duration parsers retain their behavior.

## Phase 2. File discovery and parsing

- [x] Implement [platform discovery](../researches/research-2026-12-13-unified-cli-configuration.md#user-directory-priority) using Node's runtime platform. Select at most one user file and one working-directory file. Apply directory priority before extension priority.
- [x] Support explicit and disabled modes without probing automatic candidates. Preserve discovery evidence and [aliased paths](../researches/research-2026-12-13-unified-cli-configuration.md#explain-discovery-and-effective-settings) for diagnostics. If an error prevents selecting or reading the winning file, stop that search without fallback. Ignore errors probing shadowed candidates. Keep other readable sources available to Doctor.
- [x] Follow the [nonblocking open pattern](../../src/cli/terminal-theme/ghostty/configuration.ts) where supported. Check [regular-file status](../researches/research-2026-12-13-unified-cli-configuration.md#unavailable-roots-and-inspection-errors) and compare identities on the same handles used for bounded reads. Close all handles on every exit path.
- [x] Verify [overlapping selections](../researches/research-2026-12-13-unified-cli-configuration.md#overlapping-selections) for identical paths, symbolic links and hard links where supported. Retain both aliases. Process a shared target once as the project file when formats agree. Report one error before parsing when they differ.
- [x] Enforce the [1 MiB limit](../researches/research-2026-12-13-unified-cli-configuration.md#loading-and-diagnostics) per file, including the BOM. Read at most one extra byte and reject overflow before decoding. Call `decodeStructuredData` once, then pass its unchanged text and the selected filename's format to `parseStructuredData` with default limits. Preserve kinds, spans and diagnostics for validation.
- [x] Inject platform, environment and working directory inputs in table-driven tests. Use `path.posix` and `path.win32` to check candidate names, separators and root priority for macOS, Linux and Windows. Assert masked display paths separately. Under simulated WSL, verify that Linux Node.js uses Unix rules and Windows Node.js uses Windows rules.
- [x] Verify that a valid `XDG_CONFIG_HOME` replaces the user roots. On Windows, accept fully qualified drive and UNC roots. Ignore a root-relative path such as `\Config` or an incomplete UNC path such as `\\server` and confirm that normal user discovery still applies.
- [x] Test [extension priority](../researches/research-2026-12-13-unified-cli-configuration.md#filename-extension-priority) once across formats. Include a case where a higher-priority directory wins despite a lower-priority extension.
- [x] Use isolated host fixtures for missing and inaccessible paths, shadowed files and explicit path failures. Inject permission errors when host permissions make them unreliable to reproduce. Use time-bounded checks for prompt rejection of directories, dangling links and named pipes without writers where supported.
- [x] Use small injected byte limits in routine tests to verify bounded reads, BOM accounting and rejection of overflow before decoding.
- [x] Add and run `scripts/spikes/cli-configuration-limits.mjs` against the loader with its production byte limit. Use one supported format and pad a valid configuration with spaces to each size, once with a UTF-8 BOM and once without. Count the BOM when present. Verify that 1,048,575 and 1,048,576 bytes load successfully and 1,048,577 bytes trigger the byte-limit error before decoding.
- [x] Generate one fixture at a time in a unique run directory under `examples/playground/.tmp-smoke/cli-configuration-limits/`. Keep [child process deadlines](../../scripts/spikes/structured-data-limits/process.mjs) active through stream closure. On success, failure or cancellation, remove only files and directories the run owns. If shutdown or ownership is uncertain, stop cleanup and report the relative path for inspection.
- [x] Follow the [spike retention conventions](../guides/testing.md#structured-data-resource-checks). With `--keep-results`, retain only `summary.json` on success and print its path to stderr. Document usage and `--help` in the testing guide. Record the six loader outcomes and cleanup checks in the unified job record separately from the [in-memory parser spike](jobs/2026-12-13-internal-structured-data-parsing.md#manual-resource-verification).

## Phase 3. Preference resolution and validation

- [x] Retain the first fatal diagnostic for each failed parse without validating partial data. Collect validation issues independently from every successfully parsed file. Apply [validation scope](../researches/research-2026-12-13-unified-cli-configuration.md#validation-scope) to file, global, parent and command errors, including aliases. File-wide and global failures suppress all effective settings. Namespace and command errors leave unrelated sections usable.
- [x] Resolve [source priority](../researches/research-2026-12-13-unified-cli-configuration.md#source-priority) before applying defaults or inheritance. Preserve explicit `false` and the winning source even when normalized values match. Verify a model-only project override preserves user reasoning and retention.
- [x] Resolve the benchmark comparison as one selection. Reject conflicts within each source and replace the entire comparison across sources. Calculate [workload counts](../researches/research-2026-12-13-unified-cli-configuration.md#benchmark-workload-counts) after valid overrides without expanding pairs.
- [x] Map diagnostic spans with one on-demand `createPositionLookup` per file. Retain both definition sites in one issue, identify exceeded limits and omit positions for failures before parsing. Build the [invocation snapshot](../researches/research-2026-12-13-unified-cli-configuration.md#invocation-snapshot) for execution and Doctor without retaining file text, parsed documents or position indexes.
- [x] Test the resolver independently of Commander and terminal output. Verify that duplicate definitions block the file while a valid float or date in `runs` invalidates only `codex-bench`. Cover malformed namespaces and leaves, invalid lower-priority files and duplicate cases with small fixtures.
- [x] Test each product and sum with synthetic counts, without expanding matrices, allocating trials or starting Codex. For one pair with one warm-up, accept `Number.MAX_SAFE_INTEGER - 1` measured runs and reject one more. Verify a smaller override can repair an unsafe total while a malformed input still fails.

## Phase 4. CLI startup and global options

- [x] Integrate `--config <path>` and `--no-config` into [CLI startup](../../src/command.ts). Reject conflicting modes and repeated `--config`. Protect flag-like option values and tokens after `--`.
- [x] Use the same resolution path for bare TTY startup and explicit `interactive`. Apply [theme precedence](../researches/research-2026-12-13-unified-cli-configuration.md#color-theme-resolution) before palette detection. Preserve per-stream color suppression and the non-TTY startup diagnostic.
- [x] When configuration blocks a command, write a concise diagnostic to stderr and exit 2 before work begins. Keep help, version, standalone Doctor and `--no-config` usable with broken automatic files.
- [x] Run one normal command with `--absolute` and `--config` pointing to an invalid file outside known roots. Verify that stderr shows `<external>` and omits the private path.
- [x] Exercise all three file modes through the built Node CLI and verify that `auto` can replace a fixed theme and fall back to Dark. Compare the startup snapshots from both Interactive entry points and check explicit preference overrides there. Verify helper execution in Phase 6.

## Phase 5. Doctor configuration inspection

- [x] Add [`doctor config`](../researches/research-2026-12-13-unified-cli-configuration.md#doctor-configuration-inspection) with only `--json` and `--help` as local options. Reject positional targets and misplaced options. Serve help without discovery.
- [x] Report the package version, applicable platform roots, selected sources, effective settings, workload estimates and corrective actions. Distinguish [overall health and section validity](../researches/research-2026-12-13-unified-cli-configuration.md#separate-overall-health-from-section-validity). Count each issue once.
- [x] Extend general Doctor summary, details and JSON while preserving existing fields and exit behavior. Add an Interactive Configuration view that reads the startup snapshot and returns to the menu.
- [x] Compare text and JSON locations with the shared lookup for option errors and both sites of a definition conflict. Show decoding failures without invented positions. Verify one JSON document on stdout with `--json` and exit 0 for healthy configuration or 2 for errors.
- [x] Check [Doctor text and JSON](../researches/research-2026-12-13-unified-cli-configuration.md#explain-discovery-and-effective-settings) with representative Unix and Windows inputs. Show only applicable root labels and aliases, report XDG availability on both platforms and keep paths masked even with `--absolute`.
- [x] Omit raw tokens and exception text. Verify that text and JSON output escape terminal controls in keys, identifiers and aliased paths without changing decoded JSON values.
- [x] Confirm that neither `doctor config` nor the Interactive Configuration view writes files, runs dependency checks or workflows, starts Codex or contacts providers. Preserve the existing dependency checks in general Doctor.

## Phase 6. Interactive and direct Codex Helpers

- [ ] Isolate the [SDK transport tests](../../test/codex-adapters/direct/execution-transport.app.test.ts) before reusing the recorder. Give each child an allowlisted environment with temporary `HOME` and `CODEX_HOME`. Verify that focused runs exclude caller credentials and use only the fixture executable for requests.
- [ ] Apply `[interactive]` throughout the [menu session](../../src/cli/interactive/session.ts). Use each [direct helper section](../researches/research-2026-12-13-unified-cli-configuration.md#flag-support-matrix) only for its command and aliases. Preserve helper selection and request consent.
- [ ] Compare standalone `doctor config` with direct helpers and aliases using identical file settings. Check direct CLI overrides through execution separately. For bare and explicit Interactive startup, compare helper execution with the Configuration snapshot in the menu, including explicit startup overrides.
- [ ] Capture SDK arguments to verify model, provider, speed and effort, including inheritance, default `low` and tier mapping. Verify per-attempt timeouts and retention with synthetic helper requests.
- [ ] Show the [dedicated retention line](../researches/research-2026-12-13-unified-cli-configuration.md#session-retention-presentation) once after helper selection and before separate request consent or execution. Keep direct command output unchanged. Document project provider and deletion risks in the [execution guide](../guides/codex-execution-configuration.md).
- [ ] Test skipped assistance, declined consent, retries and all three modes using synthetic sessions. Check mode and source at exact fit, one column less, wrapping and unknown width in both palettes and plain output.

## Phase 7. Codex benchmark integration

- [ ] Remove the `process.env` fallback from [`startCliBenchmark`](../../test/codex-benchmark/fixtures/runner.ts) and the [Node presentation test](../../test/codex-benchmark/benchmark-presentation.app.test.ts). Share a check that `HOME`, `CODEX_HOME` and `CDX_CHORES_CODEX_PATH` point to the fixture's directories and synthetic executable. Verify that both launchers reject missing or mismatched settings before spawning a child, including when the executable path is correct but the file is absent.
- [ ] Apply [comparison replacement](../researches/research-2026-12-13-unified-cli-configuration.md#benchmark-selection-compatibility) to the [benchmark command](../../src/cli/commands/codex-bench.ts). Resolve other preferences independently. Add `--no-compact` and `--no-show-token-usage` and reject conflicting boolean flags.
- [ ] Use the same checked counts for Doctor, execution and [progress](../../src/cli/codex-bench/progress.ts). Verify unsafe workloads exit 2 before prompt reads, expansion or Codex startup, including with `--json` and redirected stderr.
- [ ] Show retention once below the human workload summary on stderr. Preserve JSON output, cleanup safeguards and failure reporting. Document project workload, provider and retention risks in the [benchmark guide](../guides/codex-benchmark.md).
- [ ] Let `startCliBenchmark` omit `--runs`. Verify that a file setting of `runs = 2` yields two measured trials per pair (default 3). Compare Doctor estimates with [simulated app-server](../../test/codex-benchmark/fixtures/benchmark-app-server.mjs) trials using identical file settings for each scenario. Cover matrices, ordered duplicates and missing axes. Test single-axis CLI overrides separately. Verify inherited reasoning, advertised tiers, unavailable speeds, boolean overrides and JSON priority over compact output.

## Phase 8. Documentation and final verification

- [ ] Publish a unified configuration guide with examples for discovery, overrides, inspection and recovery. Connect it to CLI help, Doctor usage, [environment controls](../guides/environment-variables.md), [terminal color](../guides/cli-output-and-color.md), execution, timeout and benchmark guides. Show how to inspect unfamiliar projects, force `keep` or bypass files.
- [ ] Reconcile the [test catalog](../references/test-suite-case-matrices.md#current-catalog) with the research scenarios. Run `bun run lint`, `bun run format:check`, `bunx tsc --noEmit` and the [managed regression suites](../guides/testing.md#choose-a-suite). For installed Codex checks, isolate temporary sessions and route model requests to the [loopback provider](../../test/codex-benchmark/fixtures/speed-provider.ts).
- [ ] Rebuild with `bun run build`. On the available host, exercise `node dist/esm/bin.mjs` on each [supported Node.js line](../guides/testing.md#platform-requirements-and-verification-coverage) with isolated files in all three formats, both Doctor outputs and small synthetic workloads. Keep simulated path cases outside this compatibility check. Record the host OS, exact Node.js versions and native results separately from simulated coverage. Confirm the dependency graph is unchanged.
- [ ] Manually compare bundle size with the pre-integration build. Extend the configuration spike to run the packaged CLI in fresh Node.js processes with the same isolated environment and working directory. Compare `doctor config --json` loading a synthetic project file with `--no-config doctor config --json` while leaving the file in place. Record the runtime, workload, elapsed time through report completion and peak memory in the unified job record. This startup comparison includes report generation.
- [ ] Review help, examples, links, metadata and the full implementation range against recorded behavior. Resolve findings and reconcile the checklists and evidence before marking the plan, research and job record complete under the [documentation policy](../../DOCUMENTATION_POLICY.md).
