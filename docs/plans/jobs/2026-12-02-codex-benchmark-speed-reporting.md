---
title: "Codex benchmark speed reporting and compact layout"
created-date: 2026-12-02
status: in-progress
agent: codex
---

Resolve the terminal reporting concerns in [issue #100](https://github.com/dev-pi2pie/cdx-chores/issues/100). [Implementation plan](../plan-2026-12-02-codex-benchmark-speed-reporting.md) · [Research](../../researches/research-2026-12-02-codex-benchmark-speed-reporting.md)

| Phase | Changes and decisions | Checkpoints | Verification | Reviewed range and outcome |
| --- | --- | --- | --- | --- |
| 1 | Label both speed columns, simplify the compact footer, and retain the timing notes with spacing before the prompt source. | Baseline `97a4e21c` | 40 focused tests passed, covering both modes and both selectors. The paired synthetic output check also passed. | Pending |

## Before and after

| Case | Baseline `97a4e21c` | Implementation |
| --- | --- | --- |
| Compact, redirected | `Requested` and `Medians · served speed unknown`. | `Requested speed` and `Medians`. |
| Detailed | Served-speed sentence before the timing notes. Prompt source immediately follows the notes. | Both timing notes remain, with a blank line before the prompt source. |
| JSON and unavailable speed | Fast recorded `sentTier: "priority"` and `servedSpeed: null`. The unavailable Ultrafast trial recorded `sentTier: null`, `servedSpeed: null`, and an unavailable diagnostic on stderr. | Same fields, status, and diagnostic. |

Phase 1 focused checks used `bun test --config=/dev/null` with the [renderer](../../../test/codex-benchmark/render.unit.test.ts), [CLI presentation](../../../test/codex-benchmark/benchmark-presentation.app.test.ts), and [JSON report](../../../test/codex-benchmark/benchmark-json.app.test.ts) test files.
