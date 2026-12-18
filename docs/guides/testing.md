---
title: "Contributor Testing Guide"
created-date: 2026-09-06
modified-date: 2026-12-18
status: completed
agent: codex
---

## Choose a suite

Run commands from the repository root after installing the repository dependencies. Bun runs the development tests; the CLI and package run on Node.js.

| Command | Use it for |
| --- | --- |
| `bun run test:unit` | In-process logic, transformations, and injected behavior without integration dependencies |
| `bun run test:integration:app` | Application processes, filesystem workflows, native dependencies, and test-runner behavior |
| `bun run test:integration:codex` | Protocol and discovery checks using the repository-installed Codex CLI under [Codex test isolation](#codex-test-isolation) |
| `bun run test:integration:pandoc` | Conversion and HTML-processing checks using Pandoc |
| `bun run test:all` | All four suites, sequentially in the order above |

These commands use the managed runner for prerequisite checks, process handling, reports, and cleanup. Each accepts one optional flag, `--keep-results`:

```bash
bun run test:unit
bun run test:all --keep-results
```

Each selected suite checks its prerequisites and runs once, without automatic retries. Missing prerequisites fail the suite. `test:all` continues after a failed suite when its processes have stopped and its files can be safely handled. Cancellation or unresolved process/file ownership stops further scheduling.

## Terminal appearance checks

Regular terminal-theme tests format supplied Light, Dark and unavailable values. They run on any host, including machines without a supported terminal. Run terminal-specific profile, configuration and protocol replays directly with Bun. Run the packaged palette spike with Node after building the CLI. The [terminal research scripts](../../scripts/spikes/adaptive-color-research/) also include probes for use in a disposable pane. Record real-app compatibility only after checking the built CLI in that terminal. [Fresh-pane procedure](../researches/research-2026-12-04-adaptive-cli-presentation.md#fresh-pane-acceptance-procedure)

```sh
bun scripts/spikes/adaptive-color-research/palette-selection.ts
bun scripts/spikes/adaptive-color-research/ghostty-config-replay.ts
bun scripts/spikes/adaptive-color-research/iterm-profile-replay.ts
bun scripts/spikes/adaptive-color-research/rex-stream-replay.ts
node scripts/spikes/adaptive-color-research/rex-protocol.mjs
bun run build
node scripts/spikes/adaptive-color-research/ghostty-packaged-palette.ts
bun scripts/spikes/adaptive-color-research.mjs startup
```

For a real-pane check, open a disposable Ghostty or iTerm2 pane with a fixed theme, or a Rex pane with a declared scheme. Confirm Light or Dark independently. Run `node scripts/spikes/adaptive-color-research/fresh-pane.ts light` (or `dark`) and follow the queued-input prompts. Repeat with `--color-theme=auto`.

## Platform requirements and verification coverage

All suites require Bun, compatible `ps` output, and POSIX process-group access. The runner checks these capabilities before creating a run directory. Process observation uses `ps -e` with PID, parent PID, group ID, state, and accounting-name fields. It uses `/bin/ps`, or `/usr/bin/ps` if the first path is absent, independently of the caller's `PATH`.

Execution has been verified on macOS. [Linux ARM64 verification](../plans/jobs/2026-12-15-cli-configuration-behavior-refinement.md#54-pandoc-managed-suite-execution-reliability) also covers the managed Pandoc suite. Passing prerequisite checks alone does not establish full platform compatibility. The test runner's requirements are separate from the package's Node.js runtime requirements.

Additional prerequisites depend on the selected suite:

| Suite | Additional prerequisites |
| --- | --- |
| Unit | None |
| Application | Node.js with `node:sqlite`; bash, git, zip, unzip, jq and shell utilities; DuckDB under Bun and Node.js; the matching existing DuckDB `excel` and `sqlite_scanner` extension cache; PDF.js |
| Codex | Node.js, the repository-installed Codex CLI at `node_modules/.bin/codex` and Git for temporary SDK test repositories |
| Pandoc | Pandoc on `PATH` with a readable version from `pandoc --version` |

For PDF rendering, follow `cdx-chores doctor` and use [Pandoc 2.0 or newer](markdown-pdf-usage.md#requirements). The [suite preflight](../../scripts/testing/execution/prerequisite-probe.ts) records the installed version without imposing a separate minimum or maximum. Some reader assertions depend on the installed version because [list parsing differs across releases](markdown-pdf-usage.md#codex-helper-choice).

Application and Codex preflight check the Node.js executable on `PATH` against `engines.node` in [`package.json`](../../package.json). The supported range is `^22.24.0 || ^24.24.0 || >=26.15.1`. The 22.x and 24.x minimums follow the [December 2026 Node.js security releases](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases). Node.js 26.15.1 includes the [critical `JSON.parse()` fix](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability). Node.js 23 and 25 remain unsupported.

Keep package dependencies aligned with the lockfile. The runner checks installed tools and existing native caches. It does not install tools or download missing DuckDB extensions. Install or repair a reported prerequisite before retrying. See the [suite requirements](../../scripts/testing/suites/suite-policy.ts) and [Node.js baseline verification](../plans/jobs/2026-12-14-nodejs-security-baseline-refresh.md#verification).

Application tests require Excel and SQLite extensions matching the installed DuckDB runtime. After a DuckDB upgrade, extensions cached for an older runtime do not satisfy preflight. From the repository root, build the current checkout and explicitly install its matching extensions before running the application suite or `test:all`:

```bash
bun run build
bun run cli data duckdb extension install --all-supported
```

See [DuckDB extension setup](data-duckdb-usage.md) for inspection and troubleshooting.

## CI publishing runtimes

The [npm](../../.github/workflows/publish-npm-packages.yml) and [GitHub Packages](../../.github/workflows/publish-github-packages.yml) workflows pin Node.js 24.24.0 and Bun 1.4.5. Both run `bun install --frozen-lockfile` before building the package.

Actions are pinned to full commit SHAs with release-version comments. The release-notes workflow uses the pinned git-cliff action's default executable version without a separate override. The npm publish step keeps `NODE_AUTH_TOKEN: ""` for its generated registry configuration and authenticates through OIDC; GitHub Packages uses `GITHUB_TOKEN`. The current publishing workflows build packages but do not run the managed test suites. Run the applicable checks before publishing. See the [CI action and runtime refresh record](../plans/jobs/2026-10-23-ci-action-pins-and-runtime-refresh.md) for the reviewed pins, verification, and remaining hardening work.

## Environment and isolation

Each managed suite receives its own temporary home, Codex home, Git configuration, XDG directories, and temporary directories. The runner forwards an explicit allowlist of environment variables, including `PATH` for declared tools. Contributor credentials, personal configuration, and loader flags are excluded.

Application preflight validates and copies the required DuckDB cache into the isolated home. It selects the cache using the installed DuckDB version and runtime platform identifier. Codex tests use isolated configuration with plugins disabled.

Create any configuration a test needs inside its fixtures. Tests should run independently of a contributor's signed-in account or shell configuration. For the product's environment behavior, see [Environment variables](environment-variables.md).

### Codex test isolation

Automated tests and CI must never send prompts to a live model provider, use personal credentials or access personal Codex sessions. Any live inference requires a separately authorized manual check outside the test suites and CI.

| Suite | How to verify Codex behavior |
| --- | --- |
| Unit | Inject responses or test pure logic without starting Codex. |
| Application | Use an [SDK argument recorder](../../test/codex-adapters/direct/execution-transport.app.test.ts), a [simulated app-server](../../test/codex-benchmark/fixtures/benchmark-app-server.mjs) or a [synthetic SDK executable](../../test/codex-benchmark/fixtures/sdk-retention-executable.mjs). Check [invalid CLI inputs](../../test/codex-benchmark/benchmark-validation.app.test.ts) before any Codex launch. |
| Codex | Use the installed CLI for [protocol and discovery checks](../../test/codex-info/live-protocol.codex.test.ts). Route model requests to a [loopback provider](../../test/codex-benchmark/fixtures/speed-provider.ts) that returns predetermined responses. |

Build child environments from an allowlist. For model requests, set `HOME` and `CODEX_HOME` to temporary fixture directories. Set `USERPROFILE` to the fixture home as well when launching the CLI so Windows configuration discovery stays isolated. Keep generated threads, rollouts and retention operations inside the fixture. Apply the same rules to [focused runs](#focused-local-testing), where the managed runner does not provide isolation.

For data and Markdown PDF command tests that send prompts, use [`runCodexCli`](../../test/helpers/codex-fixture-environment.ts). It disables Bun's automatic environment file loading and checks each SDK launch against the [synthetic executable](../../test/helpers/fixtures/codex-fixture.mjs). Data fixtures can request a copy of the required Excel or SQLite extension. The [environment parity probe](../../test/codex-info/environment-parity.app.test.ts) deliberately varies `CODEX_HOME` while keeping the user home isolated.

The [SDK probes](../../test/codex-benchmark/fixtures/loopback.ts) check the temporary directories, environment allowlist and provider configuration. Before starting Codex, each probe sends a prompt-free `HEAD` request to the loopback address and checks the fixture ID. A closed or reused port fails the check.

If a required environment, executable or local provider is missing, fail the test before sending a prompt. Never fall back to the caller's environment, personal configuration or a live provider.

## Progress, results, and cancellation

Test stdout and stderr stream live to their corresponding destinations. Stage lines show prerequisite checks, execution, result validation, and cleanup. During quiet periods, an elapsed-time line can appear after 10 seconds with terminal stdout or 30 seconds with redirected stdout, at a line boundary.

Runner styling follows stdout's terminal state. Set `NO_COLOR` to disable color; an empty value also disables it. Bun's reporter uses color when both stdout and stderr are terminals and `NO_COLOR` is absent. Redirecting either stream makes the reporter plain. `FORCE_COLOR` cannot enable reporter color under these conditions. See [CLI output and color](cli-output-and-color.md).

Check the command's exit status to determine success. It covers the tests, process shutdown, retained-output validation, cleanup, and output delivery. The final summary lists suite outcomes, report counts, prerequisite versions, errors, and any retained or unresolved paths.

Each run creates a unique directory under `examples/playground/.tmp-tests/`. After verifying that its processes have stopped and its directories remain owned by the run, the runner handles files as follows:

| Mode | Files after completion |
| --- | --- |
| Default | Remove scratch space and results, including after test failure |
| `--keep-results` | Remove scratch space; keep reports, `summary.json`, and registered fixture outputs under the reported results path |

The 420-second (7-minute) limit applies to Application execution. Wall time for a full `test:all` run includes all four suites, preflight, report validation, and cleanup. For a passing run with `--keep-results`, find `result.elapsedMs` for the `app` entry’s `test` stage in `summary.json`. Subtract it from 420,000 ms for a conservative headroom estimate, since it includes post-exit draining. Individual JUnit case times can overlap. See the [suite policy](../../scripts/testing/suites/suite-policy.ts).

Retained results include only reports and designated outputs. Full fixtures and transcripts of streamed stdout/stderr are excluded. Export manifests identify the registered files and whether they contain successful results or failure diagnostics.

Use Ctrl-C to cancel. The runner attempts to stop its processes within a bounded time. If process observation fails or process/directory ownership cannot be verified, the command fails and reports paths whose cleanup could not be verified. Before removing leftovers, resolve any live processes and inspect the exact reported path. Preserve directories belonging to other runs.

If output delivery fails, treat the output as incomplete and check its destination. The runner limits test output to 8 MiB per suite, queued output to 1 MiB, and stalled writes/final drainage to four seconds. A broken or blocked output destination fails the command.

## Focused local testing

For a focused development loop, use Bun to select an exact file:

```bash
bun test ./test/rename/direct/template.unit.test.ts
bun test ./test/markdown-pdf/actions/rendering/pandoc-language.pandoc.test.ts --path-ignore-patterns '**/fixtures/**'
```

Bare `bun test` selects unit files. By default, `bunfig.toml` excludes `.app.test.ts`, `.codex.test.ts`, `.pandoc.test.ts`, and fixture inputs. The second example replaces the ignore patterns so Bun can select an integration file while excluding fixtures.

Direct Bun commands skip the managed runner’s prerequisite checks, isolated homes, retention and suite-wide ownership checks. The [fixture launcher](../../scripts/testing/fixtures/fixture-process.ts) starts cleanup of active children on `SIGINT` or `SIGTERM` in both modes. An interrupted focused run rejects subsequent fixture launches. Only managed runs write process receipts for the suite. After a focused check, run the affected suite command to verify the managed workflow.

## Add or move tests

Keep tests under their feature or platform owner in `test/`, using one suffix: `.unit.test.ts`, `.app.test.ts`, `.codex.test.ts`, or `.pandoc.test.ts`. Choose the suite by the dependencies the test exercises. Pure transformations around Codex or Pandoc can belong in unit coverage; installed-tool invocations belong in the corresponding integration suite.

Routine suites cover product behavior and shared test infrastructure. Verify manual feature scripts explicitly, including smoke/evidence tools, evaluation launchers, and fixture generators. Keep durable product inputs and assertions under their test owner and exercise product code directly; manual commands may reuse those definitions. Product tests should not launch manual generators or depend on evaluation adapters. Preserve product assertions from mixed tests when retiring script-only checks.

Discovery rejects unknown suffixes, tests outside `test/`, duplicate ownership, and unsupported symlink entries. Paths inside `fixtures/` are inputs, not suite members. Keep feature-specific support beside its consumers; reserve `test/helpers/` for independently reused, feature-neutral infrastructure. Update the [ownership catalog](../references/test-suite-case-matrices.md) and [path correspondence](../references/test-catalog-path-correspondence.md) when a change affects their mappings.

Use `withTempFixtureDir` from [`cli-test-utils.ts`](../../test/helpers/cli-test-utils.ts), or a feature wrapper, to manage fixture creation, designated exports, and cleanup. Register individual result or diagnostic files with `registerFixtureOutput`. Use `startFixtureProcess` for owned asynchronous or detached subprocesses so the runner can verify their completion. Reuse the native prerequisite helper for installed-native checks.

Give process work explicit timeouts and shutdown budgets. Missing required tools must fail integration tests. When parsing a child's stdout as JSON, clear inherited `FORCE_COLOR` in that child's environment to keep the payload machine-readable.

To audit unit-test isolation, use [`unit-boundary-preload.ts`](../../test/helpers/unit-boundary-preload.ts), which detects attempts to use subprocesses, native dependencies, or fetch.

### Verification tools

New tests must run with the repository’s existing runtimes, declared dependencies and documented prerequisites for their suite. Use built-in APIs where possible. Do not import packages from unrelated global installations or their dependency trees. Do not install tools automatically during verification.

Discuss any new external tool before introducing it into a verification workflow. Keep agreed standalone tools such as Taplo in manual checks, outside managed suites and CI. Record their versions and results separately from automated checks.

## Source checks and built-package verification

Run the repository quality checks separately from tests:

```bash
bun run lint
bun run format:check
bunx tsc --noEmit
bun run build
```

The formatting command covers the configured source, test, script, and configuration paths. Review Markdown formatting and links separately.

For CLI help changes, review wording, examples and wrapping manually in the built CLI at narrow and wide terminal widths. Check [option registration](../references/test-suite-case-matrices.md#cli-registration) directly. Automated tests can verify exit status, output streams and whether help skips file loading and workflow startup without matching sentences or examples.

Source tests execute TypeScript with Bun, including the source CLI helper. Verify the built package under Node.js separately: after a build, exercise a representative CLI operation through `bun run cli` and check exported behavior through both `dist/esm/index.mjs` and `dist/cjs/index.cjs`. Choose operations that exercise the behavior affected by the change.

Keep manual smoke-test artifacts under ignored paths in `examples/playground/`. Retain them when needed for local review, then clean only the files created for that check. Manual checks have their own retention policy, separate from the managed runner's default cleanup. Record source tests and built-package checks separately in the relevant implementation record.

DOCX validation uses owned OS temporary storage for generated inputs, builds, packages, consumers, caches, and reports, with cleanup after confirmed process settlement. Only explicit `--smoke --keep-artifacts` exports inspectable smoke files to the approved ignored playground entry. See [manual commands and retention](../plans/jobs/2026-10-16-docx-reader-and-mammoth-replacement.md#manual-validation); routine product regressions remain test-owned.

Video frames regular unit/application tests use controlled fixtures and injected tool behavior. Real-video, installed FFmpeg/FFprobe export checks and bounded synthetic workload measurements are explicit manual smoke checks, outside those suites and CI. Run them under the relevant implementation plan's budgets. Keep private inputs, outputs, captures and identifying details out of public records; record only the processing operation and passed/failed/not-tested outcome. Public synthetic evidence can describe reproducible cases and measured results.

### Structured data compatibility checks

The [parser tests](../../test/structured-data/) use inline examples and small limits. Run the focused suite with Bun and bundle the [shared checks](../../test/structured-data/run-conformance.ts) once. Repeat the final command with each [supported Node.js version](#platform-requirements-and-verification-coverage), then remove the temporary bundle.

```bash
bun test --preload ./test/helpers/unit-boundary-preload.ts ./test/structured-data/
bun build --target=node --format=esm test/structured-data/run-conformance.ts --outfile examples/playground/.tmp-smoke/parser-checks.mjs
node examples/playground/.tmp-smoke/parser-checks.mjs
```

### Structured data resource checks

Run the [resource spike](../../scripts/spikes/structured-data-limits.mjs) separately for full-size boundaries, deep nesting, fresh-process timings and peak memory. From the repository root, use the Node.js version under test with Bun and Git on `PATH`.

```bash
node scripts/spikes/structured-data-limits.mjs
node scripts/spikes/structured-data-limits.mjs --keep-results
```

The spike builds its own private parser bundle and prints a JSON report. Each run owns a unique directory under `examples/playground/.tmp-smoke/structured-data-limits/`. By default it removes the bundle and run directory on success, failure or cancellation. On success, `--keep-results` saves only `summary.json` and reports its location on stderr. If ownership changes, cleanup stops for inspection. See the [measurements and limits](../plans/jobs/2026-12-13-internal-structured-data-parsing.md#resource-measurements).

### Configuration loader resource checks

Run the [configuration spike](../../scripts/spikes/cli-configuration-limits.mjs) from the repository root with Node.js, Bun and Git on `PATH`. It checks the loader's 1 MiB limit on disk. The [parser spike](#structured-data-resource-checks) measures parsing in memory. Neither runs in the managed suites or CI.

```sh
node scripts/spikes/cli-configuration-limits.mjs --help
node scripts/spikes/cli-configuration-limits.mjs
node scripts/spikes/cli-configuration-limits.mjs --keep-results
bun run build
node scripts/spikes/cli-configuration-limits.mjs --startup
```

The spike builds the private loader in memory and writes one padded JSON file at a time. The report on stdout lists the total bytes, BOM presence and outcome. Only inputs one byte over the limit should report `bytes`. The [job record](../plans/jobs/2026-12-13-unified-cli-configuration.md) tracks the results.

Use `--startup` after building to compare `doctor config --json` with `--no-config doctor config --json`. Four pairs of fresh Node.js processes alternate which mode runs first. Each uses the same isolated environment and directory with one project file. The spike checks that the theme comes from the project in automatic mode and from defaults in disabled mode.

The JSON report includes the platform, Node.js version, project size in bytes and each sample’s mode, elapsed milliseconds and peak resident memory in KiB. Timing covers process launch through exit, including the measurement hook and report generation. These observations describe the complete invocation and have no pass threshold.

Each invocation uses a unique directory under `examples/playground/.tmp-smoke/cli-configuration-limits/`. The spike cleans up on success, failure and cancellation. If ownership is uncertain, it stops and reports the directory for inspection. On success, `--keep-results` saves only `summary.json` and prints its path to stderr.

### DuckDB fixtures and regressions

Routine DuckDB fixtures use the installed Node API engine's default storage. The playground generator retains its `seed`, `clean` and `reset` commands. Product tests use their existing seeders and `withTempFixtureDir`, which removes temporary files after database resources close. One older-format smoke case uses a DuckDB 2 writer with `STORAGE_VERSION 'v1.5.6'` to check read-only attachment, schema/rows and unchanged bytes. Routine tests require no old engine or preserved database binary.

The [single-table fixture seeder](../../test/data-sources/fixtures/duckdb.ts) accepts an optional `storageVersion` string. Omit it to keep the engine default. Explicit values are encoded as SQL literals in `ATTACH`, and invalid or unsupported values retain DuckDB's error. Storage targets select file compatibility independently of dependency versions. Fixture regressions cover defaults, an alternate format, native errors and recovery before temporary-directory cleanup.

Reader regressions under `test/data-query/adapters/` exercise bounded result reuse, introspection failure cleanup and `VARIANT` metadata capture before closure. The [migration comparison](../plans/jobs/2026-11-06-v0.2.2-canary.2-dependency-refresh.md#comparison-evidence) also checks a database created by the 1.5.6 engine.

### DuckDB compatibility evaluation

The manual probes in [`scripts/duckdb-compatibility/`](../../scripts/duckdb-compatibility/) compare `@duckdb/node-api@1.5.6-r.2` with `2.0.0-r.1`. Use these probes to reproduce the migration comparison. Use the routine tests above to check the current implementation. For comparative evaluation, supply separate reviewed package roots, copied fixtures/databases, and isolated extension caches. Product probes require copied source and built output with the selected dependency. Keep the repository manifest and original inputs unchanged.

| Probe | Runtime | Coverage |
| --- | --- | --- |
| [`run.mjs`](../../scripts/duckdb-compatibility/run.mjs) | Node.js | SQL/API differences, bounded reader cleanup, storage creation and read-only interoperability |
| [`product.mjs`](../../scripts/duckdb-compatibility/product.mjs) | Bun | Shared source preparation, query/introspection and Parquet preview, with historical reader-reuse failures or adapted cleanup checks |
| [`built.mjs`](../../scripts/duckdb-compatibility/built.mjs) | Node.js | Built CLI query/extract, shaped Excel, precision, and database immutability |
| [`extensions.mjs`](../../scripts/duckdb-compatibility/extensions.mjs) | Node.js or Bun | Explicit signed installation, offline loading, and corrupt/incompatible extension rejection |

The first three probes accept `--package-root` and an empty `--work-dir`. Their headers list additional required inputs. The extension probe accepts `--scratch-dir` and creates a unique cache. It downloads extensions explicitly. Review npm artifacts before executing any probe, and preserve DuckDB signature and engine/platform checks.

The original product probe records the reader-reuse failure seen during migration. To verify that a migrated candidate closes the reader and can reuse its connection, run `product.mjs` with `--generation candidate --expect-reader-cleanup`. See the [migration record](../plans/jobs/2026-11-06-v0.2.2-canary.2-dependency-refresh.md) for the original results.
