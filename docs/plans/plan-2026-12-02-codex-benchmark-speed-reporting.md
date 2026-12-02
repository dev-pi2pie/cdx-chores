---
title: "Codex benchmark speed reporting and compact layout"
created-date: 2026-12-02
status: completed
agent: codex
---

## Outcome and scope

Resolve [issue #100](https://github.com/dev-pi2pie/cdx-chores/issues/100) by making the requested speed explicit in terminal reports and explaining the serving-tier limitation in the guide. Let the compact comparison switch from a table to labeled blocks when the table would wrap. The fit decision covers the comparison headers and rows. The terminal may wrap prompt source, displayed prompt text, and token totals independently. Preserve trial diagnostics, timing and token calculations, and the JSON report contract, including `servedSpeed: null`.

## Unified job record

[Implementation record](jobs/2026-12-02-codex-benchmark-speed-reporting.md)

When this plan is adopted, add it to the research's **Related Plans** section. When Phase 1 begins, create one `docs/plans/jobs/YYYY-MM-DD-codex-benchmark-speed-reporting.md` with the actual implementation start date and `in-progress` status. Link this plan, the research, and the issue from the record, and link the record from the plan and research. Use the same record through closeout and capture implementation decisions, changed files, validation commands and outcomes, before/after comparisons, review findings, and any remaining limits.

Use a compact phase table with one row per phase and these columns:

| Phase | Changes and decisions | Checkpoints | Verification | Reviewed range and outcome |
| --- | --- | --- | --- | --- |

Write commit references with `git rev-parse --short=8 <commit>`. For each validated phase checkpoint, record the base and tip as `base..tip` and the revision tested. If a review fix changes the tip, validate and review the widened range before closing the checklist. Track record-only updates as evidence rather than identifying them as the revision tested for a product change.

Add a compact before/after table using the same synthetic fixtures and terminal widths on the baseline and implementation revisions. Record the observed report wording, a fitting compact table, a width that triggers the block layout, and redirected output. Include a short excerpt where it illustrates a difference, such as a retained sample count or a wrapped field. Use repository-relative links and omit local setup, scratch paths, and session details.

## Phase 1. Clarify terminal report wording

- [x] Capture baseline outputs for both terminal modes using completed fixture trials, and capture the JSON contract and an unavailable trial diagnostic for comparison.
- [x] Use `Requested speed` in both terminal modes. Make the compact footer exactly `Medians`. Remove the served-speed sentence from the detailed report, retain both timing notes, and add a blank line before `Prompt source`.
- [x] Verify both terminal modes with both selectors, `--case MODEL=SPEED` and `--codex-speed`. Assert the requested speed in the completed row, the expected footer or timing notes, and the absence of the old caveat. Check JSON and unavailable-speed diagnostics against the baseline. [Renderer tests](../../test/codex-benchmark/render.unit.test.ts) · [CLI presentation tests](../../test/codex-benchmark/benchmark-presentation.app.test.ts) · [JSON tests](../../test/codex-benchmark/benchmark-json.app.test.ts)
- [x] Follow-up. Remove the standalone `Medians` footer from compact tables and labeled blocks. Verify both layouts preserve sample-count annotations and keep the optional prompt and token-usage sections readable. Record the before/after output and the follow-up's separate reviewed range in the unified job record.

## Phase 2. Adapt the compact comparison to terminal width

- [x] Measure the formatted comparison headers and rows in display columns. On a TTY, use the reported stdout width at print time. Render the table when it fits, including an exact fit under the renderer's character-width rules. Use a consistent table for redirected stdout and when no usable width is reported. Reuse existing display-width and terminal-text handling. [Renderer](../../src/cli/codex-bench/render.ts) · [Display width helpers](../../src/cli/text-display-width.ts)
- [x] When the table is wider than the available space, render one labeled block per model and requested speed pair. Preserve field order, full identifiers, units, completion counts, inherited and unavailable values, and metric sample annotations. Wrap long values within their fields.
- [x] Exercise short and long synthetic identifiers, including wide Unicode characters, at the measured table width, one column above, one below, and a width that requires block fields to wrap. Check that the same values and labels are present in both layouts. Verify that a compact TTY falls back to the table when its column count is missing or zero.
- [x] At the comparison table's exact-fit width, check three cases independently. Use a prompt source path wider than the terminal with prompt text hidden, displayed prompt text wider than the terminal, and a token totals line wider than the terminal. Verify that each case still prints the comparison as a table and includes its optional output.
- [x] Run controlled TTY and redirected checks through the Node CLI with synthetic app-server data. Rerun the focused renderer, CLI presentation, and JSON tests and record the result for each. Check right-edge wrapping where the terminal and renderer may count characters such as `—` differently. Distinguish controlled output from direct visual verification and record any unverified environments. [CLI fixtures](../../test/codex-benchmark/fixtures/runner.ts) · [Testing guide](../guides/testing.md)

## Phase 3. Docs validation

- [x] Update the benchmark guide with the verified report behavior. Explain how both selectors request a speed, what the column shows for inherited settings, and why the serving tier remains unobserved. Explain that each compact metric takes the median of its usable measured samples and that a one-sample median equals that sample. Describe the compact layout decision and its scope, including redirected output. [Benchmark guide](../guides/codex-benchmark.md)
- [x] Update the research with verified implementation evidence. Check the plan, research, and unified job record links, along with anchors, examples, and lifecycle metadata, against the [documentation policy](../../DOCUMENTATION_POLICY.md).
- [x] Review the affected docs against the product behavior and recorded evidence. Resolve findings, record the exact reviewed range and outcome, and reconcile the plan checklist and plan, research, and job statuses. Mark work complete when the checks and evidence support it.

## Related Research

- [Interpreting Speed in Codex Benchmark Reports](../researches/research-2026-12-02-codex-benchmark-speed-reporting.md)
