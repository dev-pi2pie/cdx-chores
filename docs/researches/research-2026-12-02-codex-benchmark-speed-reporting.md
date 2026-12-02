---
title: "Interpreting Speed in Codex Benchmark Reports"
created-date: 2026-12-02
modified-date: 2026-12-02
status: in-progress
agent: codex
---

## Goal

Explain why `codex-bench` reports that served speed is unknown and what readers can infer from compact, detailed, and JSON output. Use those distinctions to guide a terminal report that stays clear as the available width changes. [^issue]

## Why the message was added

The original benchmark compared first-token time, output rate, and turn duration across requested speeds. Its first live check recorded the tier sent with each request and the resulting timings. The app-server reported the configured thread tier and the turn's completion status. The integration had no documented field for the serving tier. The original research proposed a note below the table to make that limit visible. A Fast trial can finish sooner while its serving tier remains unobserved. [^original]

The first detailed renderer placed `Served speed is unknown.` beside two timing notes. Compact mode carried it into `Medians · served speed unknown`. Both modes printed the caveat even when every measured trial completed. Issue #100 describes how that placement could make the caveat read like a warning about the current run. The guide already explains the limitation alongside the results and JSON fields. [^detailed-commit] [^compact-commit] [^issue] [^guide]

## What each report mode establishes

| Mode | Evidence a reader gets | How to read it |
| --- | --- | --- |
| Compact | `Requested speed`, `Done`, and the median of the usable samples for each metric. | `Fast` identifies the selection for the row. `3/3` counts measured turns that completed. A metric can use fewer samples than the completion count. |
| Detailed | `Requested speed`, `Completed`, timing summaries, and notes on first-token timing and throughput. | The speed and completion columns carry the same meaning as in compact mode. The timing columns show a single value for one usable sample, a range for two, and minimum / median / maximum for three or more. The first recorded token can precede visible text, and throughput includes reasoning tokens over the full turn duration. |
| JSON | Per-trial `requestedSpeed`, `configuredTier`, `sentTier`, `status`, and `servedSpeed`, plus report summaries. | A reader can distinguish the selection, the reported thread configuration, the explicit tier on a queued `turn/start` write, and the trial outcome. `servedSpeed: null` records the lack of a serving-tier observation. |

Both `--case MODEL=SPEED` and `--codex-speed` supply a requested speed. Three cases illustrate how to read the output. [^guide] [^renderer] [^report]

- **Explicit Fast, trial completed.** A `Fast` row and a completed count support a timing comparison grouped by requested speed. JSON can also show `sentTier: "priority"` for that trial. Completion and timing supply no independent serving-tier measurement. [^trial] [^report]
- **Inherited speed, configured Fast.** Both terminal modes can display `Inherited (configured Fast)` from the thread metadata of completed measured trials. The label describes the reported configuration. JSON records inheritance as `requestedSpeed: null` and carries any reported configuration in `configuredTier`. [^renderer] [^report]
- **Requested speed unavailable.** The terminal summary groups planned trials under the requested speed even when none completed. The per-trial diagnostic on stderr explains an unavailable outcome, for example when the catalog omits the tier for that model. JSON also records `status: "unavailable"` and its error for the affected trial. A row with zero completed trials by itself leaves the cause open. [^trial] [^command] [^unavailable-test]

## Compact layout experiment

The prototype rendered three synthetic model and speed pairs at controlled widths in a pseudo-terminal (PTY). The explicit Fast and inherited pairs each completed three measured trials. The Fast pair had two usable first-token samples, and the third pair requested an unavailable speed. The two fixtures used the same results with different generated identifiers. The wider fixture used longer English identifiers with fullwidth Latin letters.

A terminal column is one horizontal character cell. An ASCII letter or space uses one cell, while a fullwidth Latin letter uses two in this experiment. Window size and font size affect how many columns are available. The prototype uses the column count reported by the terminal. The short-identifier table needs 106 cells across its widest line, including padding and gaps between fields. An 80-column terminal has 26 fewer cells than that line needs.

| Fixture | Terminal columns needed | One column above | Exact fit | One column below | At 24 columns |
| --- | ---: | --- | --- | --- | --- |
| Short ASCII identifiers | 106 columns | 107 columns · table | 106 columns · table | 105 columns · labeled blocks | 30 lines of blocks |
| Longer identifiers with fullwidth Latin letters | 164 columns | 165 columns · table | 164 columns · table | 163 columns · labeled blocks | 40 lines of blocks |

Both tables fit at their measured widths. Forcing either table to render one column below its measured width wrapped the last cell of each row. At 80 columns, the short-identifier fixture used labeled blocks. Each `Turn (s)` field stayed on one line, and the repeated first-token label made the two medians easy to compare. The Fast median showed `(2 samples)` alongside its value. At 24 columns, long identifiers and annotated metrics needed continuation lines, making comparisons slower to scan. Redirected stdout used the table and was identical across the widths tested for each fixture.

The exact-fit result depends on the renderer and terminal agreeing on character widths. When the terminal treated the three `—` placeholders in the unavailable row as two columns each, the row needed three additional columns. Controlled PTY checks through the Node CLI verified the layout switch. Direct visual checks in interactive terminals remain open.

## Recommended presentation

Use the guide to explain that the serving tier is unobserved. Use `Requested speed` in both terminal modes so the selection is clear in a standalone comparison. In detailed mode, retain both timing notes and put a blank line before `Prompt source` so the notes read together. Trial-specific diagnostics belong on stderr. [^issue] [^guide] [^renderer]

The initial Phase 1 change left `Medians` as a standalone compact footer. The Phase 1 follow-up removed it from both compact layouts and added spacing before optional prompt and token output. Explain the calculation in the guide. Each compact metric shows the median of its own usable measured samples for that model and requested speed. With one usable sample, the median is that sample's value. The terminal still shows sample-count annotations when a metric uses fewer samples than the completed-trial count. [^report]

For the compact comparison, use the display width of the formatted table headers and rows to decide whether the table fits the terminal width at print time. If it would wrap, print one labeled block per model and requested speed pair. Keep fields in table order, wrap long values within their fields, and preserve the full model identifier and each metric's sample count. Use a consistent table for redirected stdout.

The terminal may wrap the prompt source path, displayed prompt text, and token totals independently. At a given terminal width, the same comparison should use the same layout with or without those sections.

```text
Model: <model>
Requested speed: Fast
Effort: Inherited (Low)
Done: 3/3
First token (s): 0.23 (2 samples)
Output tok/s: 80.0
Turn (s): 1.00
```

## Implementation evidence

The CLI checks verified both speed selectors, the timing notes in detailed mode, and the JSON serving-tier field. In the built Node CLI, a synthetic compact comparison fit at 91 display columns and switched to labeled blocks at 90. The footer follow-up removed the standalone `Medians` line while retaining sample annotations and separating optional output. The guide now explains how to read the calculated values and when the compact layout changes. See the implementation record for the before/after outputs and reviewed revisions. [^guide]

## Related Plans

- [Implementation plan](../plans/plan-2026-12-02-codex-benchmark-speed-reporting.md)
- [Implementation record](../plans/jobs/2026-12-02-codex-benchmark-speed-reporting.md)

[^issue]: [GitHub issue #100](https://github.com/dev-pi2pie/cdx-chores/issues/100).
[^original]: [Original benchmark research and live check](research-2026-11-18-codex-cli-benchmark.md#first-live-check) and [terminal report rationale](research-2026-11-18-codex-cli-benchmark.md#metrics-and-reporting).
[^detailed-commit]: [Initial detailed renderer](https://github.com/dev-pi2pie/cdx-chores/commit/3f92b2498a5664825149917fa569bad8e10a694e).
[^compact-commit]: [Initial compact renderer](https://github.com/dev-pi2pie/cdx-chores/commit/d8c647ce86c67e70aa3d4ab4d7dc793b94ab2946).
[^guide]: [Benchmark guide](../guides/codex-benchmark.md#read-the-results).
[^renderer]: [Terminal report renderer](../../src/cli/codex-bench/render.ts).
[^report]: [Benchmark report builder](../../src/cli/codex-bench/report.ts).
[^trial]: [Benchmark trial execution](../../src/adapters/codex/benchmark/index.ts).
[^command]: [Diagnostic and report output](../../src/cli/commands/codex-bench.ts).
[^unavailable-test]: [Unavailable speed in the CLI fixture](../../test/codex-benchmark/benchmark-json.app.test.ts#L115).
