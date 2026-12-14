---
title: "Internal structured data parsing implementation"
created-date: 2026-12-13
modified-date: 2026-12-14
status: completed
agent: codex
---

## Scope

Track all seven phases of the [implementation plan](../plan-2026-12-13-internal-structured-data-parsing.md) against the [parsing research](../../researches/research-2026-12-13-internal-structured-data-parsing.md). The baseline is `63e4b59f`. CLI integration has a [separate plan](../plan-2026-12-13-unified-cli-configuration.md).

## Baseline

Baseline checks passed for lint, formatting, 2,762 unit cases and 2,830 application cases. The default `bunx tsc --noEmit` reported six errors in two ignored playground scripts. Checking repository files with the same compiler options passed.

## Recurring checks

Checks used Bun 1.4.5 and Node.js 26.15.0 unless a compatibility run specifies another version. Phases 1–6 passed focused tests with the unit isolation preload, `bun run test:unit`, lint, formatting, repository-only type checking, the package build and a private Node.js smoke test. Phase 7 records the broader regression results and the separate spike checks. Checklist and record commits follow the reviewed code ranges.

## Phase 1. Internal API, decoding and shared infrastructure

Established the private types, byte decoder, position lookup, origin tree and provisional budgets. Pinned the [fixture inventories](../../../test/structured-data/fixtures/README.md) and compared 318 JSON and 895 TOML input and expectation files with the upstream bytes.

Verified `3d1e53fc` with 8 focused and 2,770 managed unit cases. The Node.js check exercised BOM removal, malformed bytes and UTF-16 positions.

Review of `63e4b59f..55245a0b` identified that array positions and object keys could diverge from their origins. Deriving append indices and requiring string member keys fixed both cases. Re-review of `63e4b59f..3d1e53fc` found no outstanding issues.

## Phase 2. Strict JSON and JSONC

Implemented one iterative JSON and JSONC reader with decoded-key checks, exact integers, tagged floats and source spans. Comments and trailing commas are enabled only in JSONC.

Verified `218c4068` with 15 focused and 2,777 managed unit cases. The Node.js check covered exact numbers, duplicates and format differences. A preliminary pass over all 318 JSON inputs found two intentional duplicate-key rejections among upstream acceptance cases. Formal conformance reporting remains in Phase 6.

Review of `3aa970aa..218c4068` found no actionable issues.

## Phase 3. TOML keys, strings and scalar values

Implemented TOML keys, four string forms, exact integers, tagged floats and temporal values. Offset leap seconds use the UTC insertion dates listed by IANA. Refresh the list when a new insertion is announced.

Verified `08640a2b` with 20 focused and 2,782 managed unit cases. The Node.js check covered dotted keys, escapes, Unicode, numeric precision and an offset leap second.

Review of `6434e503..6ac80e1b` found that direct string input could admit lone surrogates in quoted keys and values. The reader now checks raw Unicode scalars. Re-review of `6434e503..08640a2b` found no outstanding issues.

## Phase 4. TOML arrays and inline tables

Added an iterative reader for mixed arrays and multiline inline tables. Dotted assignments reuse their parents and reject attempts to extend closed values.

Verified `2053727c` with 26 focused and 2,788 managed unit cases. Tests exercised 12,000 nested arrays with raised limits and smaller depth and node boundaries. The Node.js check covered nested values and conflicts.

Review of `3296380e..701e2260` identified missing coverage for where a value ends. Tests now check the cursor and span before comments and line breaks. Re-review of `3296380e..2053727c` found no outstanding issues.

## Phase 5. TOML documents, tables and definition conflicts

Connected JSON, JSONC and TOML through [the private entry point](../../../src/structured-data/index.ts). TOML documents track implicit parents, dotted assignments, explicit headers and the current element of each array of tables. Conflict diagnostics retain both key spans.

Verified `332f5ff2` with 33 focused, 2,795 managed unit and 2,830 managed application cases. A preliminary Node.js 26.15.0 run accepted 214 valid TOML files and rejected 467 invalid files. The 318 JSON inputs showed the same two intentional duplicate rejections. Two deeply nested invalid JSON inputs reached the depth limit. Phase 6 covers semantic comparisons, syntax checks for the depth cases and the supported Node.js matrix.

Review of `399fdede..332f5ff2` and cumulative review of `63e4b59f..332f5ff2` found no actionable issues. The limits were provisional until Phase 7. The CLI plan was still a draft at this checkpoint.

## Phase 6. Format conformance and cross-format verification

Verified all 895 pinned TOML paths against the upstream manifest. The [shared checks](../../../test/structured-data/fixtures/README.md#run-the-compatibility-checks) compare typed values and independently check raw tokens, JSONC extensions and per-format locations for equivalent settings and ordered cases.

Verified `e78a0a7d` with 38 focused and 2,800 managed unit cases on Bun 1.4.5. The same test-only bundle passed separately on Node.js 22.23.5, 24.15.0 and 26.0.0. All four runs produced the following results.

| Corpus | Accepted | Decoding | Syntax or definition | Depth |
| --- | ---: | ---: | ---: | ---: |
| TOML 1.1 valid | 214 typed matches | 0 | 0 | 0 |
| TOML 1.1 invalid | 0 | 11 | 456 | 0 |
| JSON required acceptance | 93 | 0 | 2 duplicates | 0 |
| JSON required rejection | 0 | 12 | 174 syntax | 2 |
| JSON implementation-defined | 22 | 13 | 0 | 0 |

JSON rejects both upstream duplicate-key examples to preserve the first definition. The grammar checks allow up to 512 levels so the valid 500-level input passes. Shorter versions of both over-depth malformed inputs fail on syntax.

Review of `b21b1528..e18358a9` identified gaps in JSONC value checks and signed float spans. Independent assertions now catch truncated URLs, reordered elements and dropped plus signs. Re-review of `b21b1528..e78a0a7d` found no outstanding issues.

## Phase 7. Resource limits, compatibility and completion

Adopted the measured defaults. Routine tests use small injected limits and pinned grammar cases. The opt-in spike owns full-size boundaries, synthetic deep inputs and memory measurements.

Verified the private parser and conformance suite at `0d9dd62f` with 38 focused cases on Bun 1.4.5. Lint, formatting, repository-only type checking and the package build passed. Node.js 22.23.5, 24.15.0 and 26.0.0 each passed the Phase 6 corpus, the separate default-limit checks, built CLI frontmatter extraction and ESM and CommonJS CSV checks. The package dry run matched all 66 baseline paths and both sets of 17 public exports. Dependencies, lockfile and build entries were unchanged. Fixtures and verification code stayed out of the package.

The managed `bun run test:all` run passed Unit, Application and Codex. It did not pass Pandoc. An early run lost process visibility and the final run exceeded the 30-second suite deadline. All 114 Pandoc cases passed directly across the same six files in 30.09 seconds. The timeout and the six baseline TypeScript errors in ignored scripts remain unchanged. Markdown frontmatter and document rename application tests passed. The [catalog](../../references/test-suite-case-matrices.md#current-catalog) covers the seven new unit files. No historical test paths moved.

### Review and verification scope

- `269a7255..1eac143d` needed combined byte and node pressure, separate lookup costs and exact large-integer assertions. Re-review of `269a7255..45829ec1` confirmed the fixes.
- `269a7255..8b7c57f7` moved synthetic peak checks out of regular tests. Review of `269a7255..e4d29226` identified cancellation and partial-report cleanup issues in the new manual spike.
- `269a7255..0d9dd62f` addressed stalled workers and incomplete writes. Manual checks verified automatic cleanup on success, interruption and failure, preservation of unrelated files and retention of only `summary.json` with `--keep-results`. Review raised two remaining concerns about inherited pipes and workspace replacement.
- The final change at `c60e632c` affected only spike supervision. It bounded output capture, enforced deadlines through stream closure and rechecked directory ownership. Focused checks covered pipe closure and cleanup. Review of `269a7255..c60e632c` and `63e4b59f..c60e632c` found no outstanding issues.

### Manual resource verification

Run the [manual spike](../../../scripts/spikes/structured-data-limits.mjs) when changing parser limits, investigating memory or timing regressions, or comparing Node.js versions. It [checks production limits and deep nesting](../../../scripts/spikes/structured-data-limits/checks.mjs) for JSON, JSONC and TOML, then measures [19 generated workloads](../../../scripts/spikes/structured-data-limits/workloads.mjs) outside the regular test suites.

#### Usage and retention

From the repository root, use the Node.js version under test with Bun and Git on `PATH`. Choose one command per invocation. The spike builds its own parser bundle.

```bash
node scripts/spikes/structured-data-limits.mjs --help
node scripts/spikes/structured-data-limits.mjs
node scripts/spikes/structured-data-limits.mjs --keep-results
```

`--help` prints usage without running checks. Both run modes print the JSON report to stdout on success. By default, the spike removes its bundle and unique run directory after success, failure or cancellation. If directory ownership changes, [cleanup](../../../scripts/spikes/structured-data-limits/workspace.mjs) stops for inspection.

On success, `--keep-results` retains only `examples/playground/.tmp-smoke/structured-data-limits/run-<id>/summary.json` and prints its path to stderr. Each retained run has its own directory. Later runs leave earlier reports in place.

#### Resource footprint

- **Disk.** The script and its five helpers total 16,301 bytes. The temporary parser bundle was about 20 KiB. Allow roughly 5 KiB per retained report, an estimate for 19 workloads.
- **Inputs.** The spike sends generated inputs to workers through stdin without writing fixture files. The largest input is 1,048,577 bytes, one byte above the recommended CLI loader cap. The in-memory parser accepts it.
- **Memory.** The highest worker peak was 134.5 MiB after parsing and 152.8 MiB after position lookup. These readings include the Node.js runtime and exclude the controller and build process.

#### Report fields

The report identifies the Node.js version (`node`), the check result (`limits` equals `"passed"`) and the sample count per mode (`repetitions`). Each entry in `results` summarizes one workload.

| Fields | How to read them |
| --- | --- |
| `name`, `bytes` | Workload name and input size in bytes, including any BOM. |
| `outcome` | `ok` means the input parsed. `depth`, `nodes` and `numericTokenLength` identify expected rejections. An unexpected outcome fails the run. |
| `decodeMs`, `parseMs`, `lookupMs` | Median milliseconds for decoding, parsing and building the line index to locate the end of the input. |
| `baselineMiB`, `peakMiB`, `lookupPeakMiB` | Highest worker peak RSS in MiB for the baseline, after parsing and after lookup. These are separate readings. Do not add them. |

### Resource measurements

Following the [testing guide](../../guides/testing.md#structured-data-resource-checks), each workload ran in five fresh parser processes and five matching baseline processes per Node.js version. The baseline loaded the same modules and bytes and skipped decoding, parsing and lookup. Timings exclude process startup and input generation.

The table shows the range of median times in milliseconds across the three Node.js versions and the highest peak RSS in MiB at each stage across all runs.

| Selected input | Bytes | Decode | Parse | Lookup | Baseline RSS | Parsed RSS | Indexed RSS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TOML settings | 123 | 0.026–0.030 | 0.509–0.551 | 0.035–0.036 | 62.2 | 62.0 | 62.0 |
| 1,000 pairs | 23,950 | 0.026–0.031 | 1.083–2.326 | 0.327–0.483 | 61.9 | 64.3 | 67.0 |
| 10,000 pairs | 248,950 | 0.067–0.070 | 4.875–6.162 | 0.869–1.876 | 62.4 | 73.2 | 73.3 |
| 10,000 dotted siblings | 258,890 | 0.066–0.071 | 16.058–19.412 | 1.011–1.286 | 62.3 | 80.9 | 81.0 |
| 100,000 dotted parents | 200,003 | 0.060–0.064 | 0.322–0.352 | 0.709–1.456 | 62.2 | 62.5 | 65.4 |
| 100,000 digits | 100,000 | 0.036–0.081 | 2.276–3.004 | 0.415–1.085 | 62.0 | 69.7 | 69.8 |
| 32 levels | 64 | 0.025–0.028 | 0.233–0.298 | 0.031–0.034 | 62.0 | 62.0 | 62.0 |
| 256 digits | 258 | 0.024–0.030 | 0.398–0.424 | 0.034–0.039 | 61.8 | 62.1 | 62.1 |
| 65,536 nodes | 196,606 | 0.063–0.088 | 30.578–36.616 | 0.913–2.047 | 62.2 | 130.5 | 130.5 |
| 40,000 pairs, cap − 1 | 1,048,575 | 0.256–0.723 | 14.959–16.770 | 3.029–3.315 | 63.9 | 87.1 | 87.2 |
| 40,000 pairs, cap | 1,048,576 | 0.261–0.715 | 15.807–17.501 | 3.214–3.512 | 64.0 | 86.8 | 86.9 |
| 40,000 pairs, cap + 1 | 1,048,577 | 0.256–0.737 | 15.558–17.032 | 2.601–3.460 | 64.1 | 87.0 | 87.0 |
| Dense lines, both limits | 1,048,576 | 0.245–0.723 | 29.391–44.315 | 6.024–8.170 | 64.0 | 134.5 | 152.8 |

Full-size boundary checks used the default parser call. Depths 31 and 32, node counts 65,535 and 65,536 and numeric lengths 255 and 256 passed. The next step above each threshold failed with the expected limit and source span. Accepted integers retained the exact `bigint` and complete token span.

The long path hit the depth limit and the long integer hit the numeric limit. The three 40,000-pair files included a BOM and space padding. All parsed in memory, including the file one byte above the recommended cap. The dense input combined the cap, 65,536 nodes and 851,967 line breaks.

### CLI handoff

Use the [private API](../../../src/structured-data/index.ts) at `c60e632c`. Keep the [parser defaults](../../researches/research-2026-12-13-internal-structured-data-parsing.md#resource-limits) of 32 levels, 65,536 nodes and 256 characters per numeric token. The node budget bounds the cost of small containers while accommodating large lists. The 1 MiB loader recommendation leaves room for 10,000 formatted cases and bounds the input available for scanning and indexing. Count the BOM in bounded reads. Build the position lookup only when needed and reuse it within a file. The [CLI plan](../plan-2026-12-13-unified-cli-configuration.md) was a draft at handoff. See the [CLI verification record](2026-12-13-unified-cli-configuration.md#phase-8-documentation-and-final-verification) for the integration results.

## 2026-12-14 follow-up. Fixture integrity

The [fixture integrity update](2026-12-14-structured-data-fixture-integrity.md) moved the upstream path comparison to inventory refreshes. Routine tests still check the pinned inventories and individual file contents.
