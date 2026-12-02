---
title: "Codex benchmark speed reporting and compact layout"
created-date: 2026-12-02
status: completed
agent: codex
---

Resolve the terminal reporting concerns in [issue #100](https://github.com/dev-pi2pie/cdx-chores/issues/100). [Implementation plan](../plan-2026-12-02-codex-benchmark-speed-reporting.md) · [Research](../../researches/research-2026-12-02-codex-benchmark-speed-reporting.md)

| Phase | Changes and decisions | Checkpoints | Verification | Reviewed range and outcome |
| --- | --- | --- | --- | --- |
| 1 | Label both speed columns, simplify the compact footer, and retain the timing notes with spacing before the prompt source. | `f3d5ad6e` | 40 focused tests passed, covering both modes and both selectors. The paired synthetic output check also passed. | `97a4e21c..f3d5ad6e` · No material findings. |
| 2 | Select the compact layout from the formatted table width and wrap labeled fields at grapheme boundaries. Add permanent Node CLI coverage for the switch below exact fit. | `a869aad1`, `146c4f8d` | Build and synthetic PTY probe passed on `a869aad1`. On `146c4f8d`, 9 renderer, 2 display-width, 24 presentation, and 14 JSON tests passed. | `f3d5ad6e..a869aad1` · Code review found no maintainability issues. Test review found a missing CLI regression. Re-review of `f3d5ad6e..146c4f8d` confirmed the test fix. |
| 1 follow-up | Remove the compact footer and separate optional output with blank lines. | `6427ff3a` | 47 focused renderer, CLI presentation, and JSON tests passed. The Node build and synthetic PTY probe also passed. | `19fa5f35..6427ff3a` · No material findings. |
| 3 | Explain requested speed, compact medians, and layout selection in the guide. Link the verified results from the research. | `50d6e5bd` | The build, 49 focused tests, and two synthetic CLI probes passed on the code at `6268b182`. Checked CLI help, relative links, and anchors. | `6268b182..50d6e5bd` · No material documentation findings. |

The cumulative code and test reviews covered `97a4e21c..50d6e5bd` and found no material issues. This range ends at the verified guide and research checkpoint. The final closeout records the review and reconciles the checklist and document statuses.

## Before and after

| Case | Baseline `97a4e21c` | Implementation |
| --- | --- | --- |
| Compact, redirected | `Requested` and `Medians · served speed unknown`. | `Requested speed` and `Medians`. |
| Detailed | Served-speed sentence before the timing notes. Prompt source immediately follows the notes. | Both timing notes remain, with a blank line before the prompt source. |
| JSON and unavailable speed | Fast recorded `sentTier: "priority"` and `servedSpeed: null`. The unavailable Ultrafast trial recorded `sentTier: null`, `servedSpeed: null`, and an unavailable diagnostic on stderr. | Same fields, status, and diagnostic. |

Phase 1 focused checks used `bun test --config=/dev/null` with the [renderer](../../../test/codex-benchmark/render.unit.test.ts), [CLI presentation](../../../test/codex-benchmark/benchmark-presentation.app.test.ts), and [JSON report](../../../test/codex-benchmark/benchmark-json.app.test.ts) test files.

Phase 2 reran those files and the [display-width tests](../../../test/cli-foundations/inline-rendering/display-width.unit.test.ts). It also ran `bun run build` and a synthetic app-server probe through the Node CLI with controlled stdout widths. Both sides of the layout comparison used the same completed Fast and unavailable Ultrafast pairs.

| Available width | Before layout change (`f3d5ad6e`) | Adaptive comparison |
| --- | --- | --- |
| Redirected stdout | 91-column table. | 91-column table. |
| 95 columns | Table fits. | Table fits. |
| 80 columns | 91-column table exceeds the available width. | Labeled blocks retain the Fast median and the unavailable row's `0/1` and `—` values. |
| 24 columns | 91-column table exceeds the available width. | Labeled blocks wrap the long fields. The widest printed line is 21 columns. |

The updated CLI also printed the table at exactly 91 columns and blocks at 90. Terminal replay at 91 columns fit under the renderer's single-width treatment of `—`. Treating the three placeholders as double-width wrapped the unavailable row at 91 columns and fit at 94. This evidence covers controlled PTYs and terminal emulation. Direct visual checks in interactive terminals remain open.

## Phase 1 follow-up

| Compact output | Before `19fa5f35` | After `6427ff3a` |
| --- | --- | --- |
| Table at 91 columns | Last data row, blank line, then `Medians`. | Ends at the last data row. |
| Labeled blocks at 90 columns | `Turn (s): —`, blank line, then `Medians`. | Ends at `Turn (s): —`. |
| Optional output | Prompt source or token totals follow `Medians`. | A blank line separates each optional section. |

The focused tests used the same renderer, CLI presentation, and JSON files as Phase 1. They verified sample annotations in both layouts and exercised prompt source, displayed prompt text, and token totals independently at 1 column below fit and at exact fit.
