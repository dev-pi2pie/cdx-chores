# cdx-chores

A Node.js CLI for file-processing chores, tabular data workflows, rename automation, and Codex-assisted tasks.

Current command scope:

- interactive mode + nested CLI commands, including `Esc` exit on command menus
- `doctor` capability checks
- CSV / TSV / JSON conversion and preview workflows, including explicit headerless preview support
- `data extract` for shaped-table materialization across delimited, SQLite, and Excel inputs
- DuckDB-backed query, reviewed header-mapping, source-shape replay, and Parquet preview workflows
- `data stack` for assembling multiple CSV, TSV, JSONL, or JSON files and directories into one output table
- replayable `data stack` plan artifacts, dry-run diagnostics, duplicate/key checks, and optional reviewed Codex assistance
- `md to-docx` via `pandoc`, Markdown-to-PDF rendering via WeasyPrint, and Markdown PDF profile/template/project helpers
- preview-first rename flows
- `ffmpeg`-backed video wrappers, including GIF quality modes and profiles

## Quick Start

Use the latest patch release in a supported Node.js line. The minimum versions include the [December 2026 security fixes](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases).

- Node.js 22.x starting at `22.24.0`
- Node.js 24.x starting at `24.24.0`
- Node.js `26.15.0` or later

Install globally from npm:

```bash
npm install -g cdx-chores
```

Recommended first check after install:

```bash
cdx-chores doctor
```

Show command help:

```bash
cdx-chores --help
```

Start interactive mode (default when no args are provided in a TTY):

```bash
cdx-chores
```

In Interactive mode, choose `doctor`, then select `Summary`, `Details`, `JSON` or `Configuration`. Each choice prints its report and ends the session.

## CLI configuration

Save personal defaults or project overrides in `cdx-chores.toml`, `cdx-chores.jsonc` or `cdx-chores.json`. Use `--config FILE` to add a named file or `--no-auto-config --config FILE` to load it alone. Before reusing benchmark commands, review the changes to [Preset comparisons](docs/guides/cli-configuration.md#migrating-to-023-canary5) and [shared execution settings](docs/guides/cli-configuration.md#migrating-to-023-canary7).

## Command Overview

| Command group | Important subcommands                                                                                                                                         | Purpose                                                                                                         | Capability notes                                                                                                                                                                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `doctor`      | `doctor`, `doctor --details`, `doctor --json`, `doctor config`                                                                                                                 | Inspect configuration, tools and feature readiness                                                                      | Run this first on a new machine or after environment changes                                                                                                                                                                                                                                                    |
| `codex-bench` | `codex-bench` | Compare models and speeds on the same prompt | Check app-server readiness with `doctor` and [review the workload](docs/guides/codex-benchmark.md#configure-a-comparison) before running |
| `data`        | `preview`, `extract`, `query`, `query codex`, `stack`, `stack replay`, `parquet preview`, `duckdb doctor`, `duckdb extension install`, `(conversion actions)` | Tabular conversion, preview, extraction, multi-source stacking, DuckDB-backed SQL query, and Codex SQL drafting | lightweight `csv` / `tsv` / `json` preview and conversion stay on the in-memory PapaParse-backed path; `extract` is best suited to shaping one clean table, `stack` assembles many matching local sources before later work, and `query` is the expressive lane for filtering, projection, and output selection |
| `md`          | `to-docx`, `to-pdf`, `pdf-profile init`, `pdf-profile codex`, `pdf-template init`, `pdf-template codex`, `pdf-project codex`, `frontmatter-to-json`           | Markdown conversion, PDF profile/template/project generation, and metadata extraction                           | `to-docx` requires Pandoc. See [WeasyPrint compatibility](docs/guides/markdown-pdf-usage.md#weasyprint-compatibility) for PDF rendering requirements. |
| `rename`      | `file`, `batch`, `cleanup`, `apply`                                                                                                                           | Safe rename previews, cleanup flows, and replayable apply runs                                                  | Codex analyzer routes are optional, not required for standard rename usage                                                                                                                                                                                                                                      |
| `video`       | `convert`, `resize`, `gif`, `frames` | Video conversion and still-frame exports | Frames requires `ffmpeg`, `ffprobe`, and the requested image encoder; other video commands require `ffmpeg` |
| `interactive` | `interactive` or no args                                                                                                                                      | Guided menu flow for supported command groups                                                                   | Requires a TTY                                                                                                                                                                                                                                                                                                  |

Data notes:

- conversion actions are `json-to-csv`, `json-to-tsv`, `csv-to-json`, `csv-to-tsv`, `tsv-to-csv`, and `tsv-to-json`
- `data extract` materializes one shaped table from one input file to `.csv`, `.tsv`, or `.json`; its strongest shaping surface is Excel-oriented cleanup, where it can target a sheet or range, set `--header-row` and `--body-start-row`, and replay reviewed source-shape or header-mapping artifacts for awkward header bands or merged-cell layouts
- `data stack` materializes one merged table from many local files or directories; use it before `data query` when the first problem is file assembly rather than SQL
- `data query` is the current general-purpose lane when you need richer filtering or transformation logic than `data extract` exposes without SQL

## Capability Checks And External Tools

The npm package installs the CLI and its Node.js dependencies, but not every command is fully self-contained. Some workflows depend on machine-level tools or environment state outside the main CLI package.

Use `cdx-chores doctor` before relying on a command in a script, a CI job, or a fresh machine setup.

| Area                                                                    | What ships with `cdx-chores`                                                             | Additional requirement                                                                                                        | How to verify or repair                                                                                            |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `md to-docx`                                                            | Markdown-to-DOCX command wrapper                                                         | `pandoc` must be installed on `PATH`                                                                                          | Run `cdx-chores doctor`                                                                                            |
| `md to-pdf`                                                             | Markdown-to-PDF command wrapper and default HTML/CSS recipe                              | Rendering in Interactive or default direct mode requires Pandoc 2.0+ and WeasyPrint 70.0+ with `--allowed-protocols` support | Run `cdx-chores doctor`                                                                                            |
| `video convert`, `video resize`, `video gif`                            | Video command wrappers                                                                   | `ffmpeg` must be installed on `PATH`                                                                                          | Run `cdx-chores doctor`                                                                                            |
| `video frames` | Frame selection, sampling and still-image exports | `ffmpeg` and `ffprobe` on `PATH`, with the requested image encoder in the FFmpeg build | Run `cdx-chores doctor --details`; doctor reports advertised support. Verify an actual export for the intended source and mode |
| `data extract`, `data query` for `csv`, `tsv`, `parquet`                | Extract and query command surfaces plus DuckDB integration                               | DuckDB runtime must be available in the current install/runtime                                                               | Run `cdx-chores doctor`                                                                                            |
| `data extract`, `data query` for `sqlite`, `excel`                      | Extract and query command surfaces                                                       | Required DuckDB extension must be loadable for the current DuckDB runtime                                                     | Run `cdx-chores doctor`, then `cdx-chores data duckdb doctor` or `cdx-chores data duckdb extension install <name>` |
| `data extract` reviewed suggestions, `data query codex`                 | Codex-assisted source shaping, semantic header review, and natural-language SQL drafting | Codex support must be configured and an auth/session signal must be available                                                 | Run `cdx-chores doctor`                                                                                            |
| `md pdf-profile codex`, `md pdf-template codex`, `md pdf-project codex` | Codex-assisted Markdown PDF profile, template, and coordinated project drafting          | Codex support must be configured for Codex-assisted decisions; deterministic fallback paths remain available where documented | Run `cdx-chores doctor`                                                                                            |

The Codex SDK baseline for `v0.2.3-canary.7` is `@openai/codex-sdk` `0.178.0`.

Run `cdx-chores doctor config` before using Codex helpers or benchmarks in an unfamiliar project. A project file can change the provider or permanently delete new sessions. Supported direct helpers, Interactive and benchmarks share provider, reasoning effort and session retention from `[cli]`. Within each file, `[interactive]` and `[codex-bench]` override those settings for their respective commands. See the [field precedence matrix](docs/guides/cli-configuration.md#field-precedence-matrix) and [benchmark comparison rules](docs/guides/codex-benchmark.md#combine-a-preset-with-flags).

Inspect the configuration and reported catalog without drafting a helper result:

```bash
cdx-chores codex-info
cdx-chores codex-info models --details
cdx-chores codex-info providers --json
```

Provider discovery lists configured definitions only; built-ins are not
enumerated. Model metadata does not verify support through the selected provider.

Markdown PDF profile, template, and Codex-assisted profile/template/project
helpers remain available as direct CLI flows. Interactive mode also provides
`md -> to-pdf` for guided rendering and `md -> pdf-recipes` for durable recipe
authoring with an optional render handoff.

The default Doctor view summarizes workflow readiness and configuration health. Use `--details` for discovery order, selected files and dependency evidence. General `doctor --json` includes a `configuration` object and keeps its existing exit behavior.

Video frames availability requires both FFmpeg and FFprobe. Doctor separately reports advertised PNG, JPG, still-WebP, and WebP lossless support; unknown assessments remain visible. These checks inspect encoder information without reading media or generating images. Successful export still depends on the source.

Machine-readable check:

```bash
cdx-chores doctor --json
```

## Examples

### Doctor

See [Inspect and override settings](docs/guides/cli-configuration.md#inspect-and-override-settings) for file selection and recovery examples.

Compact workflow summary:

```bash
cdx-chores doctor
```

Detailed human evidence:

```bash
cdx-chores doctor --details
```

Machine-readable evidence:

```bash
cdx-chores doctor --json
```

Use `doctor config` to inspect file selection, settings and their sources without running dependency checks or starting Codex. Each global selector or display option can appear once, before, between or after the command names. Put the local `--json` option after `config`.

```bash
cdx-chores doctor config
cdx-chores doctor config --json
cdx-chores doctor config --help
cdx-chores doctor config --config benchmark.toml
cdx-chores doctor config --no-auto-config --config benchmark.toml
cdx-chores doctor config --no-config
```

Standalone `doctor config` exits with `0` for healthy configuration or `2` for any configuration error. With `--json`, both outcomes produce one JSON document on stdout. Interactive → Doctor → Configuration shows the original startup settings, including explicit Interactive flags, and leaves the session exit status unchanged.

`Files  none` means the automatic search completed without finding either optional file. `Files  skipped` means discovery was disabled. A loaded file with validation errors can still supply settings to unaffected sections. Check the source beside each value to see which preference won. Use `doctor config --json` for the full discovery evidence without dependency checks.

Startup applies the [color preference](docs/guides/cli-output-and-color.md) and validates the sections the selected command uses. See [Codex Helper preferences](docs/guides/codex-execution-configuration.md#helper-file-settings) and [benchmark comparisons](docs/guides/codex-benchmark.md#configure-a-comparison) for file settings and CLI overrides.

Focused terminal theme inspection:

```bash
cdx-chores doctor --terminal-theme
```

Doctor shows the terminal theme and its source when available, along with the palette the CLI uses. [CLI output and color](docs/guides/cli-output-and-color.md#inspect-a-terminal-theme)

### Data

JSON to CSV:

```bash
cdx-chores data json-to-csv -i ./input.json -o ./output.csv
```

JSON to TSV:

```bash
cdx-chores data json-to-tsv -i ./input.json -o ./output.tsv
```

CSV to JSON:

```bash
cdx-chores data csv-to-json -i ./input.csv -o ./output.json --pretty
```

CSV to TSV:

```bash
cdx-chores data csv-to-tsv -i ./input.csv -o ./output.tsv
```

TSV to CSV:

```bash
cdx-chores data tsv-to-csv -i ./input.tsv -o ./output.csv
```

TSV to JSON:

```bash
cdx-chores data tsv-to-json -i ./input.tsv -o ./output.json --pretty
```

Preview CSV, TSV, or JSON as a bounded table:

```bash
cdx-chores data preview ./input.csv --rows 20
cdx-chores data preview ./input.tsv --rows 20
```

Preview a headerless CSV with generated `column_n` names:

```bash
cdx-chores data preview ./input.csv --no-header
```

Interactive lightweight conversion groups these formats under:

```text
data -> convert
```

Extract one shaped table from an Excel sheet:

```bash
cdx-chores data extract ./input.xlsx --source Sheet1 --header-row 2 --body-start-row 3 -o ./output.tsv
```

Extract from a messier Excel range with explicit body rows:

```bash
cdx-chores data extract ./messy.xlsx --source Report --range A1:Z200 --header-row 4 --body-start-row 6 -o ./output.csv
```

Preview Parquet through DuckDB:

```bash
cdx-chores data parquet preview ./input.parquet --rows 20
```

Run a SQL query against one input file:

```bash
cdx-chores data query ./input.csv --sql "select * from file limit 20"
```

Draft SQL from natural-language intent:

```bash
cdx-chores data query codex ./input.csv --intent "show the top 10 rows with the highest revenue"
```

Inspect or repair DuckDB extension state for query inputs such as SQLite or Excel:

```bash
cdx-chores data duckdb doctor
cdx-chores data duckdb extension install sqlite
```

### Markdown

Markdown to DOCX:

```bash
cdx-chores md to-docx -i ./notes.md -o ./notes.docx
```

Markdown to PDF:

```bash
cdx-chores md to-pdf -i ./notes.md
```

Markdown to PDF with a report ToC:

```bash
cdx-chores md to-pdf -i ./report.md --preset report --toc --toc-depth 3
```

Generate and use a reusable Markdown PDF profile:

```bash
cdx-chores md pdf-profile init --output ./pdf-profile.yml
cdx-chores md to-pdf -i ./report.md --profile ./pdf-profile.yml --meta author="Noname"
```

Generate editable Markdown PDF template files:

```bash
cdx-chores md pdf-template init --output ./pdf-template
```

Draft a coordinated Markdown PDF project and render its accepted inputs:

```bash
cdx-chores md pdf-project codex ./report.md \
  --intent "client report with a table of contents and readable code" \
  --output ./report-pdf-project

cdx-chores md to-pdf \
  --input ./report.md \
  --bundle ./report-pdf-project \
  --output ./report.pdf
```

Markdown frontmatter to JSON:

```bash
cdx-chores md frontmatter-to-json -i ./notes.md --pretty
```

### Rename

Batch rename preview:

```bash
cdx-chores rename batch ./images --prefix gallery --dry-run
```

Single-file rename preview:

```bash
cdx-chores rename file ./images/IMG_1024.JPG --prefix gallery --dry-run
```

Cleanup an existing filename by normalizing a matched timestamp:

```bash
cdx-chores rename cleanup ./captures/'Screenshot 2026-03-02 at 4.53.04 PM.png' --hint timestamp --style slug --dry-run
```

Cleanup a directory with mixed hint families and recursive traversal:

```bash
cdx-chores rename cleanup ./captures --hint date,serial,uid --recursive --max-depth 1 --dry-run
```

Codex-assisted batch rename preview:

```bash
cdx-chores rename batch ./images --prefix gallery --codex --dry-run
```

DOCX title suggestions use the package's internal reader to extract metadata, headings, and text. Extraction attempts are limited to 8 MiB inputs and a 5-second processing deadline, separate from the Codex request timeout. Files above 8 MiB through 10 MiB fail extraction; larger files are skipped. Extraction failures retain deterministic rename fallback. See [Rename scope and Codex capabilities](docs/guides/rename-scope-and-codex-capability-guide.md) and [DOCX extraction limits](docs/references/docx-extraction.md) for content and platform limits.

Give every Codex request attempt a two-minute deadline, with a shorter image
analyzer override:

```bash
cdx-chores rename batch ./images \
  --codex \
  --codex-timeout 2m \
  --codex-images-timeout 45s \
  --dry-run
```

Apply an exact dry-run snapshot later:

```bash
cdx-chores rename apply ./rename-plan-20260225T214012Z-a1b2c3d4.csv
```

Recursive image rename with depth limit:

```bash
cdx-chores rename batch ./photos --recursive --max-depth 1 --ext jpg,png,webp --dry-run
```

Custom filename template:

```bash
cdx-chores rename batch ./images --prefix trip --pattern "{date}-{stem}-{serial}" --dry-run
```

UID-backed template example:

```bash
cdx-chores rename file ./images/IMG_1024.JPG --pattern "{uid}-{stem}" --dry-run
```

Template notes:

- placeholder families cover prefixes, stems, UIDs, dates, timestamps, and serials
- `--prefix` is optional
- `--codex` is the common smart-routing flag for CLI mode
- `--codex-images` and `--codex-docs` are explicit analyzer overrides
- `--codex-timeout` sets one per-request-attempt value, while
  `--codex-images-timeout` and `--codex-docs-timeout` override only their own
  analyzer
- timeout flags configure enabled Codex requests; they do not enable an
  analyzer
- the legacy `--codex-images-timeout-ms` and `--codex-docs-timeout-ms` flags
  remain supported during the current compatibility phase and print migration
  guidance when used
- `{uid}` renders a deterministic `uid-<token>` fragment
- `{serial...}` enables serial controls
- `--serial-width` uses a digit count such as `2` or `4`, not `#`
- use `docs/guides/rename-common-usage.md` for the complete template contract

Cleanup notes:

- `rename cleanup <path>` accepts either a single file or a directory
- `--hint` is the canonical flag and `--hints` is accepted as an alias
- supported hint families are `date`, `timestamp`, `serial`, and `uid`
- cleanup applies multiple hint families in this order: `timestamp`, then `date`, then `serial`, then `uid`
- `--style` defaults to `preserve`; supported values are `preserve` and `slug`
- `--timestamp-action keep|remove` applies only when `--hint timestamp` is active
- `--conflict-strategy` currently supports `skip`, `number`, and `uid-suffix`

Cleanup option comparison:

| Surface               | Current role                                              | Current values / scope                   |
| --------------------- | --------------------------------------------------------- | ---------------------------------------- |
| `--hint`              | Choose fragment families to clean                         | `date`, `timestamp`, `serial`, `uid`     |
| `--style`             | Format surviving text after cleanup                       | `preserve`, `slug`                       |
| `--timestamp-action`  | Keep or remove matched timestamp text                     | `keep`, `remove` with `--hint timestamp` |
| `--conflict-strategy` | Resolve collisions only when the cleaned target conflicts | `skip`, `number`, `uid-suffix`           |

### Video

Export one frame, a fixed frame set, or a whole-video image sequence:

```bash
cdx-chores video frames -i ./clip.mp4 --first-frame
cdx-chores video frames -i ./clip.mp4 --frame-set first-middle-last
cdx-chores video frames -i ./clip.mp4 --interval 2s --format webp
```

Choose exactly one selector or cadence. PNG is the default and requires quality `full`; JPG and WebP offer `low`, `medium`, `high`, and `full`. JPG `full` remains lossy. WebP `full` requires advertised lossless support and rejects fully transparent pixels whose RGB values the supported encoder cannot preserve; use PNG for exact RGBA in that case. `--output` names a file for one frame and a folder for sets/sequences. Explicit image extensions must match the selected format. Matching existing files require `--overwrite`; completed images remain after interruption or failure. Use `video frames --help` for selector, template, and serial options.

For guided export, run `cdx-chores` and choose **video → frames**. Select one frame, a fixed set or a whole-video sequence, configure image settings and review the filenames before export. The custom picker offers a timeline and exact frame/time input, with direct-input fallback in small terminals.

See [Video frames usage](docs/guides/video-frames-usage.md) for sampling estimates, naming, dependency capabilities, progress and partial-output rules.

Video to GIF:

```bash
cdx-chores video gif -i ./clip.mp4 -o ./clip.gif --width 480 --fps 10
```

Video to GIF with explicit quality mode:

```bash
cdx-chores video gif -i ./clip.mp4 -o ./clip-quality.gif --mode quality --width 480 --fps 10
```

Video to GIF with a quality profile:

```bash
cdx-chores video gif -i ./clip.mp4 -o ./clip-screen.gif --gif-profile screen --width 480 --fps 10
```

Video to GIF with explicit look tuning:

```bash
cdx-chores video gif -i ./clip.mp4 -o ./clip-vibrant.gif --mode quality --gif-profile video --gif-look vibrant --width 480 --fps 10
```

Video resize with aspect-ratio-preserving scale:

```bash
cdx-chores video resize -i ./clip.mp4 -o ./clip-small.mp4 --scale 0.5
```

Video resize with explicit dimensions override:

```bash
cdx-chores video resize -i ./clip.mp4 -o ./clip-720p.mp4 --width 1280 --height 720
```

## Guides

Cross-feature:

- [Codex benchmark](docs/guides/codex-benchmark.md)
- [Codex execution configuration and discovery](docs/guides/codex-execution-configuration.md)
- [Environment variables](docs/guides/environment-variables.md)
- [CLI output and color](docs/guides/cli-output-and-color.md)
- [Codex timeouts, retries, and recovery](docs/guides/codex-timeouts-retries-and-recovery.md)
- [Patterns, placeholders, and templates](docs/guides/patterns-placeholders-and-templates.md)

Rename:

- [Rename common usage](docs/guides/rename-common-usage.md)
- [Rename timestamp format matrix](docs/guides/rename-timestamp-format-matrix.md)
- [Rename scope and Codex capabilities](docs/guides/rename-scope-and-codex-capability-guide.md)
- [DOCX extraction limits and behavior](docs/references/docx-extraction.md)

Data:

- [Data preview usage](docs/guides/data-preview-usage.md)
- [Data extract usage](docs/guides/data-extract-usage.md)
- [Data stack usage](docs/guides/data-stack-usage.md)
- [Data source shape usage](docs/guides/data-source-shape-usage.md)
- [Data schema and mapping usage](docs/guides/data-schema-and-mapping-usage.md)
- [Data query usage](docs/guides/data-query-usage.md)
- [Interactive data query usage](docs/guides/data-query-interactive-usage.md)
- [Data DuckDB usage](docs/guides/data-duckdb-usage.md)
- [Data query Codex usage](docs/guides/data-query-codex-usage.md)

Video:

- [Video frames usage](docs/guides/video-frames-usage.md)
- [Video GIF usage and quality modes](docs/guides/video-gif-usage-and-quality-modes.md)
- [Video resize usage and UX](docs/guides/video-resize-usage-and-ux.md)

Markdown:

- [Markdown PDF usage](docs/guides/markdown-pdf-usage.md)
- [Interactive Markdown PDF usage](docs/guides/markdown-pdf-interactive-usage.md)
- [Markdown PDF Codex profile helper](docs/guides/markdown-pdf-codex-profile-helper.md)
- [Markdown PDF Codex template helper](docs/guides/markdown-pdf-codex-template-helper.md)
- [Markdown PDF Codex project helper](docs/guides/markdown-pdf-codex-project-helper.md)
- [Markdown frontmatter to JSON output contract](docs/guides/md-frontmatter-to-json-output-contract.md)

## Local Development

Install dependencies:

```bash
bun install
```

Run unit tests, or all suites when their prerequisites are available:

```bash
bun run test:unit
bun run test:all
```

See the [Contributor Testing Guide](docs/guides/testing.md) for suite selection,
platform requirements, prerequisites, focused testing, and retained results.

Build the package:

```bash
bun run build
```

Run the built CLI locally:

```bash
bun run cli --help
```

## License

This project is licensed under the MIT License. See the [LICENSE](https://github.com/dev-pi2pie/cdx-chores/blob/main/LICENSE) file for details.
