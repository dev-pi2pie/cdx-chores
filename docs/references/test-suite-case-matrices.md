---
title: "Test Suite Contract Ownership Catalog"
created-date: 2026-08-23
modified-date: 2026-12-16
status: completed
agent: codex
---

## Goal

Map current test ownership and the boundaries between routine coverage and manual verification. Case inventories, execution results, and migration decisions belong in tests and dated records.

Use the [Testing Guide](../guides/testing.md) for suite selection, prerequisites, and fixture lifecycle, and [Test Catalog Path Correspondence](test-catalog-path-correspondence.md) for historical-to-current paths.

## Ownership Rules

- Prefer a stable feature or platform owner over a source-shaped or command-shaped root name.
- Use boundary directories such as `actions`, `commands`, `direct`, `interactive`, `adapters`, and `evidence` only when they separate independently changing contracts.
- Keep support beside its consumers unless at least two independent feature families use a feature-neutral contract.
- Retain command coverage only for registration, parsing, option precedence, forwarding, environment, process, or exit behavior that action tests cannot protect.
- Retain vague or overlapping product coverage until an exact stronger owner is named; test-count reduction is never sufficient evidence.
- Keep manual feature-script verification outside routine suites. Preserve product assertions from mixed tests under their product owner; shared managed-test infrastructure retains its own coverage.
- Allow a temporary root or legacy location only with a named ownership reason and an event that triggers reconsideration.

## Current Catalog

| Owner                      | Current locations                                                                                                                               | Contract boundary                                                                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| CLI foundations            | `test/cli-foundations/`                                                                                                                         | command registration, root UX, Interactive platform, terminal rendering, and shared harness infrastructure |
| Data platform and features | `test/data/`, `test/data-conversion/`, `test/data-extract/`, `test/data-preview/`, `test/data-query/`, `test/data-sources/`, `test/data-stack/` | data feature actions, commands, adapters, Interactive flows, fixtures, and evidence                        |
| Doctor                     | `test/doctor/`                                                                                                                                  | inspection, report projections, command routing, workflow, and Interactive ownership                       |
| Markdown features          | `test/markdown/`, `test/markdown-docx/`, `test/markdown-frontmatter/`, `test/markdown-pdf/`                                                     | Markdown platform and feature-specific contracts                                                           |
| Rename                     | `test/rename/`, `test/document-rename/`                                                                                                         | planning, apply lifecycle, adapters, presentation, commands, and Interactive flows                         |
| Structured data            | `test/structured-data/`                                                                                                                         | decoding, parser grammar, value kinds, source locations, limits and cross-format examples                  |
| Video                      | `test/video/`                                                                                                                                   | conversion actions, frame selection/export, command behavior, and Interactive flows                        |
| Platform and utilities     | `test/codex-adapters/`, `test/fonts/`, `test/release-tooling/`, `test/utils/`                                                                   | shared adapter, font, release-tooling, and utility contracts                                               |
| Codex discovery            | `test/codex-info/`                                                                                                                              | protocol parsing, transport, and isolated installed-Codex verification                                     |
| Codex benchmark            | `test/codex-benchmark/`                                                                                                                         | [tier handling, CLI validation, trial rotation, retention and cleanup](#codex-benchmark) |
| Test runner                | `test/test-runner/`                                                                                                                             | suite discovery, prerequisites, process/output ownership, reporting, retention, and terminal presentation  |
| Shared fixtures            | `test/fixtures/`                                                                                                                                | checked-in data consumed by more than one accepted owner                                                   |
| Global helpers             | `test/helpers/`                                                                                                                                 | independently reused, feature-neutral test infrastructure only                                             |

## Coverage Boundaries

### CLI Configuration

The [configuration scenarios](../researches/research-2026-12-13-unified-cli-configuration.md#verification-scenarios) span these checks and the [benchmark fixtures](#codex-benchmark). The [refinement scenarios](../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#verification-scenarios) also cover [global argument boundaries](../../test/cli-foundations/configuration/argv.unit.test.ts), [display preferences](../../test/cli-foundations/configuration/display.app.test.ts) and [startup validation](../../test/cli-foundations/configuration/startup.app.test.ts). Packaged startup time and peak memory belong to the [manual configuration spike](../guides/testing.md#configuration-loader-resource-checks). Keep performance measurements out of the managed suites.

[Configuration tests](../../test/cli-foundations/configuration/) cover shared helper defaults, per-file Interactive overrides, removed command sections, shared validators, simulated platform paths, native file loading with POSIX symlink traversal, issue scope, preference precedence and startup routing. [Helper execution tests](../../test/cli-foundations/configuration/helper-execution.app.test.ts) compare both Interactive entry points, direct SQL drafting and `batch-rename` with Doctor using a synthetic SDK recorder. Direct header suggestions ignore shared defaults and helper errors. Rename checks cover aliases, consent and scoped timeouts. Simulated benchmarks verify shared provider, reasoning effort and retention settings, per-file overrides and independent case selection. Routine byte checks use small injected limits. Full-size files belong to the [manual loader spike](../guides/testing.md#configuration-loader-resource-checks). [Structured data tests](../../test/structured-data/) own format grammar and token classification.

[Doctor configuration tests](../../test/doctor/commands/configuration.app.test.ts) cover option placement, read-only inspection, shared files, benchmark visibility, setting sources, shared and command errors, issue locations and Interactive completion from the startup snapshot. [Report tests](../../test/doctor/actions/configuration.unit.test.ts) cover compact discovery states, platform aliases, safe wrapping and workload estimates. [Palette tests](../../test/cli-foundations/color/palette-routing.app.test.ts) check stdout theme detection and plain output. [General Doctor tests](../../test/doctor/actions/report-projections.unit.test.ts) retain dependency evidence and count configuration issues once.

[Schema checks](../../test/cli-foundations/configuration/editor-schema.app.test.ts) run the Node generator in an isolated directory and inspect the generated JSON for object and property types, allowed keys, choices, patterns, bounds and benchmark conflicts. They also check stable output and failure handling. [Build checks](../../test/release-tooling/version-sync.app.test.ts) verify that the embedded version matches `package.json` and that the generators run in the correct order. Configuration and Doctor fixtures exercise the CLI’s own JSON and JSONC validation, metadata masking and TOML positions. Package inspection, instrumented offline checks and [standalone Taplo checks](../researches/research-2026-12-13-unified-cli-configuration.md#standalone-schema-verification) remain manual.

### CLI Registration

[Codex execution scope tests](../../test/cli-foundations/options/codex-execution-scope.app.test.ts) inspect the options registered on each Commander command. Parsing checks guard against entering excluded actions. Source CLI checks cover help with a missing configuration file, output routing, exit status and rejection before input processing or file creation. Review [help wording and wrapping](../guides/testing.md#source-checks-and-built-package-verification) in the built Node.js CLI. Execution-option parsing and Codex information routing retain their separate test owners.

### Codex Benchmark

[Benchmark help](../../test/codex-benchmark/help.app.test.ts) checks successful output with missing configuration and prompt files and verifies that no Codex process starts.

[Launcher tests](../../test/codex-benchmark/benchmark-launch.app.test.ts) check Bun and Node fixture isolation, both servers used by the concurrent driver and the loopback provider configuration before dispatch. [Configuration tests](../../test/codex-benchmark/benchmark-configuration.app.test.ts) compare Doctor estimates with guarded synthetic trials. They check provider and effort requests, isolated Presets, comparison replacement, blocked startup and cleanup outcomes for warm-ups and measured trials. [Composition tests](../../test/codex-benchmark/benchmark-composition.app.test.ts) cover all nine keys across file roles, ordered Preset entries, isolated and combined Doctor estimates, and guarded synthetic trial order. [Progress tests](../../test/codex-benchmark/progress.unit.test.ts) check retention labels and width changes.

Application tests cover [rejection before launch](../../test/codex-benchmark/benchmark-validation.app.test.ts), [multi-model trial rotation](../../test/codex-benchmark/benchmark-runner.app.test.ts) and [synthetic SDK failures, cancellation and worker cleanup](../../test/codex-benchmark/sdk-retention.app.test.ts). Unit tests cover tier rejection and malformed replies.

The Codex suite checks [CLI requests and persisted rollouts](../../test/codex-benchmark/benchmark-cli.codex.test.ts), [SDK retention](../../test/codex-benchmark/sdk-retention.codex.test.ts), [PDF repair and Interactive SQL regeneration](../../test/codex-benchmark/helper-retention-routing.codex.test.ts) in isolated Git repositories and service tiers through both the [SDK](../../test/codex-benchmark/speed-wiring.codex.test.ts) and [app-server](../../test/codex-benchmark/app-server-speed-wiring.codex.test.ts). These checks use the installed CLI with [predetermined loopback responses](../guides/testing.md#codex-test-isolation).

### Document Rename

`test/document-rename/` owns document evidence extraction, title ranking, and DOCX reader/runtime coverage.

| Coverage                    | Primary owners                                                                                                                                                             |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Evidence and compatibility  | `test/document-rename/adapters/` and `test/document-rename/docx-evidence.unit.test.ts`; complete evidence/prompt expectations and adapter failure classification           |
| Reader semantics and limits | DOCX content, drawing, numbering, and resource unit suites under `test/document-rename/`; inline comparisons in `test/document-rename/adapters/docx-candidate.app.test.ts` |
| Process lifecycle           | `test/document-rename/docx-runtime.app.test.ts` and runtime unit coverage; admission, cancellation, memory checks, offline controls, and cleanup                           |

Representative adapter suites are [docx-baseline.app.test.ts](../../test/document-rename/adapters/docx-baseline.app.test.ts) for frozen compatibility, [docx-product.app.test.ts](../../test/document-rename/adapters/docx-product.app.test.ts) for product integration, and [docx-review.app.test.ts](../../test/document-rename/adapters/docx-review.app.test.ts) for regressions.

DOCX adapter regressions use a compiled Node product fixture with fixed runtime assets. The complete review corpus runs in bounded direct compiled-reader batches, while the named [supervised matrix](../../test/document-rename/fixtures/docx-review-matrix.ts) retains production-supervisor coverage and complete observation parity. Both paths preserve reader, evidence, and prompt assertions; a controlled timeout regression verifies owned settlement before fixture removal. Independent frozen expectations and fixture definitions stay under `test/document-rename/fixtures/`; content and drawing unit tests retain additional semantic assertions. Built-format comparisons, resource measurements, and installed-package checks remain explicit manual verification.

### Markdown PDF Pandoc Fixtures

The [fixture helper regression](../../test/markdown-pdf/direct/pandoc-support.app.test.ts) uses a synthetic executable in the Application suite to verify probe failure, successful version reuse, executable replacement and conversion isolation. The `.pandoc.test.ts` files under [rendering](../../test/markdown-pdf/actions/rendering/) and [direct checks](../../test/markdown-pdf/direct/) exercise the installed reader and writer.

### Video Frames

| Coverage                           | Primary owners                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Interactive selection and workflow | `test/video/interactive/`; input, menus, draft retention, cancellation, and guided export                                |
| Frame resolution and export        | `test/video/frames/`; metadata, timing, sampling, image policy/framing, staging/publication, and export lifecycle        |
| Shared input behavior              | `test/cli-foundations/path-prompts/` and `test/cli-foundations/text-inline/`; path/text draft and cancellation contracts |

[export.app.test.ts](../../test/video/frames/export.app.test.ts) exercises decoder/encoder orchestration with controlled tools; [publication.app.test.ts](../../test/video/frames/publication.app.test.ts) owns filesystem staging, publication, and cleanup. Routine frame tests use controlled tool responses and synthetic fixtures. Real media, installed encoder output, pixel/color fidelity, and workload measurements require explicit manual checks.

[frames-menus.app.test.ts](../../test/video/interactive/frames-menus.app.test.ts) preserves navigation, draft retention, validation, and results through real prompts, using explicit decoded Escape only at repeated backtracking steps. [frames-menu-bytes.app.test.ts](../../test/video/interactive/frames-menu-bytes.app.test.ts) owns real Node bare-Escape and complete/fragmented-arrow decoding, plus raw/decoded parity for naming and path flows in both editor modes. Both retain ordinary byte input and verify input release after queued effects; controller, operation, and key-parser suites retain their cancellation and settlement responsibilities. The local launcher awaits owned completion and retains scratch when settlement is unconfirmed.

### Video Frames Command and Doctor

Frame command/action and progress coverage stays under `test/video/frames/`; CLI registration and option forwarding stay under `test/video/commands/`. `test/doctor/actions/video-frames.unit.test.ts` owns dependency capability reporting. Their controlled fixtures do not establish actual encoder output.

### Streaming Process Foundation

`test/cli-foundations/process/` owns streaming records, bounded I/O, progress, and child/input/output lifecycle. Application tests exercise real Node pipes and process settlement; unit tests cover pure policies and injected failures. Generated media checks belong to manual feature verification.

The streaming cancellation fixture retains production-default grace coverage with cooperative and resistant children. Its separate input-cancellation case uses a shorter fixture-only grace and proves cancellation during an outstanding write, input abortion, and producer settlement. A local real-spawn observer distinguishes signal attempts, child-handler acknowledgements, and actual close; successful disposal and observation-pipe drainage precede the application receipt. Ownership unit tests retain unconfirmed-closure and unsettled-consumer/input failures.

### Managed Runner Output

[Report storage unit tests](../../test/test-runner/report-storage.unit.test.ts) cover the external freshness cutoff, exclusive writer snapshots and file identity during reads. [Report storage application tests](../../test/test-runner/report-storage.app.test.ts) exercise the reader with real files, including immediate writes, deliberately changed timestamps, oversized reports and replaced or linked paths.

`test/test-runner/runner-entry-output.app.test.ts` owns real entrypoint shutdown with blocked stderr in retained-results mode, using production output deadlines, plus real SIGINT cancellation. The blocked-output case keeps reading paused until child exit, requires an ordinary failed exit with confirmed settlement, verifies persisted failure evidence and scratch removal, and retains its fixture when settlement cannot be confirmed.

`test/test-runner/runner-output.app.test.ts` owns the controlled stdout/stderr by default/retained stall matrix. It verifies execution-marker delivery, the intended destination-stall diagnostic, both fallback directions, halted scheduling, and mode-specific cleanup before helper teardown. Its injected completed process results establish finalization given confirmed settlement; actual process termination remains the real-entry case's responsibility. Late-summary and fallback-failure cases retain their distinct semantics, including a passed leaf when output fails only after execution.

`output-delivery.app.test.ts` retains low-level delivery, backpressure, deadline, and disposal coverage; `finalization-delivery.app.test.ts` and `finalization.app.test.ts` retain summary recovery and filesystem ownership coverage under the same test-runner directory.

### Manual Feature Tooling

Routine suites cover product behavior and shared test infrastructure. Manual smoke/evidence scripts, evaluation launchers, and fixture generators are verified explicitly. Product inputs and assertions stay with their test owner; routine tests do not launch manual generators or verification commands.

- DOCX: `scripts/docx-candidate/launch.mjs`, `measure-launch.mjs`, and `package-check.mjs` cover built ESM/CommonJS comparisons, resource measurements, and installed-package behavior. Inputs/assertions stay under `test/document-rename/`; execution files use owned temporary storage. See [manual commands and retention](../plans/jobs/2026-10-16-docx-reader-and-mammoth-replacement.md#manual-validation).
- Markdown PDF: product materialization and saved-style/image-cover regressions stay under `test/markdown-pdf/evidence/page-number-renderer/`; renderer-evidence and smoke commands remain manual.
- Data: product tests consume durable synthetic inputs under `test/data-sources/fixtures/extract/` through test-owned helpers.
- Video: real terminal, installed FFmpeg/FFprobe, and generated/private-media checks remain outside routine suites and CI. The [built-CLI smoke command](../../scripts/spikes/video-frames-built-cli-smoke.ts) provides explicit product checks.

### Global Helpers

The shared helper files have the following responsibilities:

| Helper                                      | Retained contract                                                                                                            |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `test/helpers/ansi.ts`                      | feature-neutral ANSI stripping reused across feature owners                                                                  |
| `test/helpers/cli-action-test-utils.ts`     | action-test stream capture, CLI error assertions, no-output checks, and scoped cleanup                                       |
| `test/helpers/cli-test-utils.ts`            | Bun source-CLI process launch, repository paths, owned temporary fixture lifecycle, designated exports, and captured streams |
| `test/helpers/codex-fixture-environment.ts` | isolated command launches and synthetic SDK and discovery responses                                                          |
| `test/helpers/native-prerequisites.ts`      | lazy, cached native prerequisites with explicit failure and bounded probe ownership                                          |
| `test/helpers/native-prerequisite-probe.ts` | child probe for installed DuckDB and existing Excel/SQLite extension caches; no installation                                 |
| `test/helpers/unit-boundary-preload.ts`     | verification instrumentation rejecting process, native, and fetch dependencies, including caught attempts                    |

The Interactive harness is not a global helper. Its neutral platform lives under `test/cli-foundations/interactive-harness/`; feature mocks and scenario contracts remain with their feature owners.

## Accepted Exceptions

| Exception                                      | Current scope                                                                          | Revisit event                                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Source-aligned Markdown PDF and Codex families | existing bounded adapter, action, project, template, and renderer-evidence directories | a change that mixes owners, duplicates support, or requires a broader feature move |

Flat-root and legacy Markdown PDF Interactive deferrals are resolved. New coverage belongs under the current feature owners unless it satisfies the bounded exception above.

## Related Records

Use the [Testing Guide](../guides/testing.md) for current command usage and lifecycle guidance. The dated records below preserve their original counts, decisions, and verification scope.

- [Audit baseline](test-suite-audit-inventory.md), [catalog admission decisions](../plans/jobs/2026-08-23-test-suite-contract-and-catalog-enhancement.md#phase-2-case-matrices-and-catalog-admission), and [removal ledger](../plans/jobs/2026-08-23-test-suite-contract-and-catalog-enhancement.md#final-beforeafter-and-removal-record).
- [Catalog design research](../researches/research-2026-08-23-test-suite-contract-overlap-and-catalog.md) and [implementation record](../plans/jobs/2026-08-23-test-suite-contract-and-catalog-enhancement.md).
- [Suite lifecycle research](../researches/research-2026-09-05-multi-test-commands.md) and [feature/suite refactor record](../plans/jobs/2026-09-05-test-suite-refactor.md).
- [Application test cost research](../researches/research-2026-10-17-application-test-costs-and-timeout-budgeting.md), [implementation plan](../plans/plan-2026-10-18-application-test-costs-and-timeout-budgeting.md), and [unified execution record](../plans/jobs/2026-10-18-application-test-costs-and-timeout-budgeting.md) explain the retained assertion owners and timeout reassessment.
- [DOCX implementation](../plans/jobs/2026-10-16-docx-reader-and-mammoth-replacement.md), [test/tooling separation](../plans/jobs/2026-10-16-docx-reader-and-mammoth-replacement.md#phase-63-manual-script-simplification-and-test-ownership), and [compatibility follow-ups](../plans/jobs/2026-10-16-docx-reader-review-follow-up.md).
- [Video implementation](../plans/jobs/2026-10-01-video-frames-implementation.md), [enhancement verification](../plans/jobs/2026-10-02-video-frames-enhancement-follow-up.md#integrated-verification), [native image verification](../plans/jobs/2026-10-02-video-frames-enhancement-follow-up.md#native-image-interpretation-and-conversion), and [PNG framing correction](../plans/jobs/2026-10-02-png-idat-chunk-limit-fix.md).
