---
title: "Data Extract Usage"
created-date: 2026-03-18
modified-date: 2026-12-14
status: completed
agent: codex
---

## `data extract`

`data extract` materializes one shaped logical table from one local input file into a clean `.csv`, `.tsv`, or `.json` artifact.

To extract data from SQLite or Excel, [install the matching DuckDB extensions](data-duckdb-usage.md) first. DuckDB database inputs are attached read-only.

Today, this command is most valuable for source-shaping work, especially Excel-oriented cleanup before materialization. It remains format-general at the input level, but its distinctive shaping controls are currently centered on Excel.

This guide reflects the current shipped split where `data extract` owns direct shaped-table materialization and reviewed source-shape generation, while `data query` is the SQL lane that can later replay an accepted reviewed shape.

For the shared reviewed header-mapping artifact contract, see `docs/guides/data-schema-and-mapping-usage.md`. For the shared reviewed source-shape artifact contract and the current shape-first query relationship, see `docs/guides/data-source-shape-usage.md`. For DuckDB extension setup used by Excel and SQLite inputs, see `docs/guides/data-duckdb-usage.md`. For SQL execution instead of direct materialization, use `docs/guides/data-query-usage.md`. For multi-file or multi-directory assembly before later materialization or SQL, use `docs/guides/data-stack-usage.md`. For the shared Codex request-timeout and recovery contract, see [Codex Timeouts, Retries, and Recovery](codex-timeouts-retries-and-recovery.md).

Current boundary:

- one input file per invocation
- one shaped logical table per invocation
- no SQL in this lane
- built-in inputs: `.csv`, `.tsv`, `.parquet`, `.duckdb`
- extension-backed inputs: `.sqlite`, `.sqlite3`, `.xlsx`
- explicit headerless CSV and TSV interpretation is available through `--no-header`
- explicit Excel shaping is available through `--range <A1:Z99>`
- explicit Excel body-start selection is available through `--body-start-row <n>`
- explicit Excel header selection is available through `--header-row <n>`
- reviewed Codex source-shape suggestions can be requested through `--codex-suggest-shape`
- accepted source shapes can be reused through `--source-shape <path>`
- accepted semantic header renames can be reused through `--header-mapping <path>`
- reviewed semantic header suggestions can be requested through `--codex-suggest-headers`
- materialization runs require `--output <path>`
- output format is inferred from `.csv`, `.tsv`, or `.json`
- extracted table content is written to the output artifact, not mixed into stdout

### Support matrix

| Input family | Direct extract support | Notes                                                 |
| ------------ | ---------------------- | ----------------------------------------------------- |
| CSV / TSV    | yes                    | one implicit source                                   |
| Parquet      | yes                    | one implicit source                                   |
| SQLite       | yes                    | requires `--source` for multi-object inputs           |
| DuckDB-file  | yes                    | requires `--source`; uses `schema.table` where needed |
| Excel        | yes                    | supports current shaping controls                     |

Current intent:

- use `data extract` when you want one clean output table and do not need SQL
- use it first for awkward Excel inputs that need sheet, range, header-row, or body-start-row interpretation before export
- for nontrivial filtering, projection, aggregation, or other transformation logic across any supported format, prefer `data query` with `--output`
- for assembling many CSV, TSV, or JSONL inputs into one logical table before later work, prefer `data stack`
- when you want SQL against the exact same reviewed Excel scope, replay the accepted artifact with `data query --source-shape <path> --sql ...`

### Command shape

```bash
cdx-chores data extract <input> --output <path> [--input-format <format>] [--source <name>] [--range <A1:Z99>] [--no-header] [--body-start-row <n>] [--header-row <n>] [--source-shape <path>] [--header-mapping <path>] [--overwrite]
cdx-chores data extract <input> --source <name> --codex-suggest-shape [--write-source-shape <path>] [--input-format <format>] [--overwrite]
cdx-chores data extract <input> --codex-suggest-headers [--write-header-mapping <path>] [--input-format <format>] [--source <name>] [--range <A1:Z99>] [--no-header] [--body-start-row <n>] [--header-row <n>] [--source-shape <path>] [--overwrite]
```

Supported `--input-format` values:

- `csv`
- `tsv`
- `parquet`
- `sqlite`
- `duckdb`
- `excel`

Examples:

```bash
cdx-chores data extract ./examples/playground/data-query/basic.csv --output ./examples/playground/.tmp-tests/basic.clean.json --overwrite
cdx-chores data extract ./examples/playground/data-query/basic.tsv --output ./examples/playground/.tmp-tests/basic.clean.csv --overwrite
cdx-chores data extract ./examples/playground/data-query-probe/auto-headerless.csv --no-header --output ./examples/playground/.tmp-tests/no-head.clean.csv --overwrite
cdx-chores data extract ./examples/playground/data-query-duckdb/multi.duckdb --source users --output ./examples/playground/.tmp-tests/users.clean.json --overwrite
cdx-chores data extract ./examples/playground/data-query/multi.xlsx --source Summary --range A1:B3 --output ./examples/playground/.tmp-tests/summary.tsv --overwrite
cdx-chores data extract ./examples/playground/data-extract/stacked-merged-band.xlsx --source Sheet1 --range B7:BR20 --body-start-row 10 --header-row 7 --output ./examples/playground/.tmp-tests/stacked.clean.csv --overwrite
cdx-chores data extract ./examples/playground/data-extract/messy.xlsx --source Summary --codex-suggest-shape --write-source-shape ./shape.json
cdx-chores data extract ./examples/playground/data-extract/messy.xlsx --source-shape ./shape.json --output ./examples/playground/.tmp-tests/messy.clean.csv --overwrite
cdx-chores data extract ./examples/playground/data-extract/no-head.csv --codex-suggest-headers --write-header-mapping ./header-map.json
cdx-chores data extract ./examples/playground/data-extract/no-head.csv --header-mapping ./header-map.json --output ./examples/playground/.tmp-tests/no-head.clean.csv --overwrite
```

### Source shaping

`data extract` reuses the same explicit shaping contract as the shared query helpers.

That does not mean every tricky case belongs in `data extract`. The current design keeps reviewed reusable source-shape generation here, while richer transformation logic stays in `data query`.

`--source` is required for multi-object formats:

- SQLite: table or view name
- DuckDB-file: table or view selector, using `schema.table` where needed
- Excel: sheet name

`--range` is valid only for Excel inputs and narrows the selected sheet before the shaped table is materialized. Other input formats reject `--range`.

`--no-header` is valid only for CSV and TSV inputs:

- it keeps row 1 in the shaped data row set
- it generates deterministic placeholder names such as `column_1`, `column_2`, ...
- it is a direct input-interpretation flag, not a reviewed source-shape artifact
- when reviewed header mappings are written from an explicit `--no-header` run, that explicit choice becomes part of the exact-match header-mapping context

`--header-row <n>` is also valid only for Excel inputs:

- it uses absolute worksheet row numbering
- it changes source interpretation before semantic header review or extraction
- when `--range` is present, the header row must fall inside that rectangle
- when a reviewed `--source-shape` artifact is reused, its accepted `headerRow` becomes part of the active source shape

`--body-start-row <n>` is also valid only for Excel inputs:

- it uses absolute worksheet row numbering
- it marks the first logical body row after any header band
- when `--range` is present, the body start row must fall inside that rectangle
- when `--header-row` is also present, `body-start-row` must be greater than `header-row`
- it changes import-time source shaping rather than acting as a later row filter
- when a reviewed `--source-shape` artifact is reused, its accepted `bodyStartRow` becomes part of the active source shape

First-pass reviewed Codex source-shape help is narrower:

- valid only for Excel inputs
- still requires `--source`
- suggests an explicit `range`, `header-row`, `body-start-row`, or any valid combination of them
- writes a JSON source-shape artifact and stops before materialization

`--source-shape <path>` reuses an accepted source-shape artifact and applies the accepted sheet plus reviewed shape before extraction continues.

Important distinction:

- source-shape artifacts persist source interpretation only
- current source-shape artifacts are Excel-only
- they do not persist semantic header renames
- they do not currently persist CSV or TSV `--no-header` decisions
- `data extract` is the reviewed source-shape producer in the current direct-CLI split
- `data query` is the SQL consumer that can replay the same accepted shape with `--source-shape <path>`
- a reviewed source-shape artifact may contain only `bodyStartRow` when that is the only deterministic source change
- replaying a body-start-only artifact may still expose positional or generic columns
- when that happens, the intended next step is `--codex-suggest-headers` after `--source-shape`, followed by `--header-mapping` for final extraction

Examples:

```bash
cdx-chores data extract ./examples/playground/data-query/multi.sqlite --source users --output ./examples/playground/.tmp-tests/users.json --overwrite
cdx-chores data extract ./examples/playground/data-query-duckdb/multi.duckdb --source users --output ./examples/playground/.tmp-tests/users.json --overwrite
cdx-chores data extract ./examples/playground/data-query/multi.xlsx --source Summary --output ./examples/playground/.tmp-tests/summary.csv --overwrite
cdx-chores data extract ./examples/playground/data-query/multi.xlsx --source Summary --range A1:B3 --output ./examples/playground/.tmp-tests/summary.csv --overwrite
cdx-chores data extract ./examples/playground/data-extract/header-band.xlsx --source Summary --range B7:E12 --header-row 7 --output ./examples/playground/.tmp-tests/header-band.clean.csv --overwrite
cdx-chores data extract ./examples/playground/data-extract/stacked-merged-band.xlsx --source Sheet1 --range B7:BR20 --body-start-row 10 --header-row 7 --output ./examples/playground/.tmp-tests/stacked.clean.csv --overwrite
cdx-chores data extract ./examples/playground/data-extract/messy.xlsx --source Summary --codex-suggest-shape --write-source-shape ./shape.json
cdx-chores data extract ./examples/playground/data-extract/messy.xlsx --source-shape ./shape.json --output ./examples/playground/.tmp-tests/messy.clean.csv --overwrite
cdx-chores data extract ./examples/playground/data-extract/stacked-merged-band.xlsx --source Sheet1 --codex-suggest-shape --write-source-shape ./stacked.shape.json
cdx-chores data extract ./examples/playground/data-extract/stacked-merged-band.xlsx --source-shape ./stacked.shape.json --codex-suggest-headers --write-header-mapping ./stacked.headers.json
cdx-chores data extract ./examples/playground/data-extract/stacked-merged-band.xlsx --source-shape ./stacked.shape.json --header-mapping ./stacked.headers.json --output ./examples/playground/.tmp-tests/stacked.clean.csv --overwrite
```

### Reviewed header suggestions

`--codex-suggest-headers` stays explicitly two-step and is downstream of accepted source shaping:

1. inspect the current shaped source
2. ask Codex for semantic header suggestions
3. write a JSON header-mapping artifact
4. stop before writing the extracted output artifact

Then rerun `data extract` with the accepted `--header-mapping <path>` plus `--output <path>`.

First-pass reuse is strict:

- the artifact must match the current normalized `input.path`
- the artifact must match the current `input.format`
- optional `noHeader`, `source`, `range`, `bodyStartRow`, and `headerRow` must also match exactly when present

### Interactive mode

Interactive `data extract` is available through:

```bash
cdx-chores interactive
```

To use a different per-attempt deadline for Interactive Codex source-shape and semantic-header requests, pass the option to the `interactive` command.

✅ Correct:

```bash
cdx-chores interactive --codex-timeout 2m
```

❌ Incorrect:

```bash
cdx-chores --codex-timeout 2m
```

The root-level form is rejected. Without a flag or a timeout in `[interactive]` or `[cli]`, Interactive mode uses the 30-second default and the extract flow does not prompt for timeout configuration. Each new source-shape or header-suggestion request receives its own window using the same session value, which is preserved through review and backtracking.

The direct embedded helpers `data extract --codex-suggest-shape` and `data extract --codex-suggest-headers` remain default-only and do not accept a command-local `--codex-timeout` option in this release.

Those direct helpers also do not accept `--codex-model`, `--codex-provider`, or `--codex-reasoning-effort`: they inherit model/provider and request effort `low`. These direct suggestions ignore `[cli]` helper preferences, including retention. Interactive suggestions use the session settings from files and flags across review and backtracking. See [Codex Execution Configuration](codex-execution-configuration.md) for the supported flags and session behavior.

Choose:

1. `data`
2. `extract`

Current interactive flow:

1. choose input
2. detect format
3. choose source when needed
4. for CSV and TSV, decide whether the input should be treated as headerless
5. inspect the current shaped source
6. for suspicious whole-sheet Excel inputs, choose:
   - keep as-is
   - enter range manually
   - ask Codex to suggest shaping
7. after accepted source-shape changes, re-inspect
8. when generated placeholder headers remain, optionally review semantic header suggestions
9. review the extraction setup:
   - source interpretation choices
   - accepted semantic header choices
10. explicitly continue to output setup or revise before choosing a destination
11. choose output format:

- CSV
- TSV
- JSON

12. choose destination style:

- use default output path
- custom output path

13. review the final write summary
14. at the final write boundary, choose one of:

- write now
- go back to extraction review
- change destination
- cancel

Interactive review persistence:

- interactive reviewed source-shape and semantic header decisions are in-memory only for the current session
- interactive mode does not currently write source-shape or header-mapping JSON artifacts
- use direct CLI `--codex-suggest-shape` or `--codex-suggest-headers` when you want reusable reviewed artifacts

Interactive session tips:

- interactive `data extract` now uses one randomized flow-entry tip when interactive output is running in a TTY
- the tip is chosen from a small `data extract`-specific pool
- current examples include:
  - `Ctrl+C` aborts the current interactive session
  - source interpretation is reviewed before output setup
  - `Change destination` keeps the current extraction setup

### Output rules

- `--output <path>` is required for materialization runs
- `.csv`, `.tsv`, and `.json` are inferred from the output path extension
- `--overwrite` is required to replace an existing output artifact
- materialization status lines are written to stderr
- suggestion runs write the mapping summary to stdout and artifact status lines to stderr
- interactive extract defaults to the input path with the extension replaced by the selected output format
- interactive extraction review covers source interpretation and any accepted semantic header choices before output setup begins

### Smoke fixtures

Reset the public-safe manual smoke fixtures under `examples/playground/data-extract/`:

```bash
node scripts/generate-data-extract-fixtures.mjs reset
```

Regenerate the dedicated hard merged-band workbook fixture:

```bash
node scripts/generate-stacked-merged-band-fixture.mjs reset
```

Current note:

- `examples/playground/data-extract/stacked-merged-band.xlsx` is the public-safe repro for the stacked merged-band Excel shaping class
- `--range B7:BR20 --header-row 7` is still insufficient on that workbook because it does not identify where real body rows begin
- the supported deterministic fix is `--range B7:BR20 --body-start-row 10 --header-row 7`

Reset the fixture set into a custom directory:

```bash
node scripts/generate-data-extract-fixtures.mjs reset --output-dir examples/playground/.tmp-tests/data-extract-smoke
```

Reset the dedicated hard merged-band workbook into a custom directory:

```bash
node scripts/generate-stacked-merged-band-fixture.mjs reset --output-dir examples/playground/.tmp-tests/data-extract-smoke
```

### DuckDB readiness

Excel and SQLite extraction use the same DuckDB-backed source preparation as `data query`.

If the required extension is missing, install it explicitly and retry:

```bash
cdx-chores data duckdb extension install sqlite
cdx-chores data duckdb extension install excel
```
