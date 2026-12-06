---
title: "CLI TUI Architecture Guide"
created-date: 2026-03-02
modified-date: 2026-12-06
status: completed
agent: codex
---

## Goal

Document the current `src/cli/tui/` boundary in `cdx-chores` and record the intended viewport boundary for future table or preview surfaces without implementing `src/cli/tui/viewport.ts` prematurely.

## Current Module Boundary

The current terminal UI split is:

- `src/cli/tui/raw-session.ts`
  - raw-mode session setup and teardown
  - `emitKeypressEvents(stdin)` ownership
  - cursor visibility restore during session lifecycle
  - prompt-local teardown hook support
- `src/cli/tui/keys.ts`
  - stateful escape/key parser
  - arrow normalization
  - bare-escape abort callback handling
- `src/cli/tui/screen.ts`
  - reusable terminal output helpers
  - line clearing
  - cursor movement
  - cursor visibility helpers
  - `beep`
  - `dim`
- `src/cli/tui/waiting-indicator.ts`
  - delayed single-line waiting sessions
  - shared Braille frames for progress presenters
- `src/cli/prompts/path-inline.ts`
  - path-prompt controller
  - prompt-local state
  - path suggestion and sibling-preview orchestration
  - key-to-action mapping for the path prompt

Design rule:

- `src/cli/tui/**` owns reusable terminal mechanics
- `src/cli/prompts/**` owns prompt-domain behavior

### Reusing the waiting indicator

Use `startWaitingIndicator(stream, label)` through the workflow's presenter for an uninterrupted wait on a single status line. Start at the helper call after any setup or consent prompt. On a TTY with `TERM` other than `dumb`, the indicator owns the 250 ms first-frame delay, the 100 ms redraw timer, and width-aware redraw on resize. `updateLabel()` carries the latest label into the next redraw and preserves the original first-frame deadline. The workflow or request runner owns cancellation and timeouts. The presenter calls `stop()` when the wait ends, before writing an outcome or yielding to the next prompt. `stop()` cancels the timer, removes the resize listener, and clears any drawn line. The presenter owns plain output when the stream is redirected. [Waiting indicator](../../src/cli/tui/waiting-indicator.ts)

Markdown PDF Project preparation shares one progress session across consecutive Profile and Template helper calls in direct and interactive modes. The first call starts the indicator through the Codex presenter. The next call updates its label. If Template starts before the original 250 ms deadline and the session is still active at that deadline, the first frame uses the Template label. A session that ends sooner draws no frame. The Codex runners own request timeouts. Project preparation stops the session in `finally`, and the presenter clears the line before printing the TTY outcome. The direct summary or interactive review follows. A replacement request after an interactive revision gets a fresh delay once it reaches its helper call. [Project preparation](../../src/cli/markdown-pdf/project-codex/prepared.ts) · [Codex presenter](../../src/cli/actions/codex-progress.ts)

For a display with its own layout and cadence, import `BRAILLE_WAITING_FRAMES` to reuse the glyphs. The `video frames` presenter draws its first TTY view immediately and owns the 500 ms default redraw cadence, counters, elapsed time, controls, and pause and resume display. The direct action and interactive operation own cancellation. On abort the presenter shows a static `Stopping` view while work settles. The operation stops and clears progress before printing the result or returning to the prompt, and the interactive operation releases raw input before the next prompt takes over. [Frame presenter](../../src/cli/actions/video-frames-progress.ts) · [Direct action](../../src/cli/actions/video-frames.ts) · [Interactive operation](../../src/cli/interactive/video-frames/operation.ts)

## Why This Boundary Exists

This split keeps future terminal surfaces from depending on path-prompt internals while avoiding a broad framework abstraction.

In practice, it means:

- path prompts can reuse raw session and key parsing
- a future table/preview surface can reuse those same primitives
- filesystem suggestion logic does not leak into generic TUI modules

## Deferred Viewport Boundary

`src/cli/tui/viewport.ts` is intentionally deferred until a real consumer exists.

The intended future concerns are:

- visible row count
- offset clamping
- page up/down movement
- home/end movement
- row-window calculations independent of any specific renderer

The intended non-goals for the first viewport module are:

- column layout policy
- ANSI rendering
- prompt-domain behavior
- data fetching/parsing

Recommended future layering for a table or preview surface:

1. data source
2. viewport/window math
3. renderer
4. controller

This keeps the eventual viewport helper narrowly scoped and prevents overdesign before `data preview` or another table consumer actually lands.

## Path Inline Notes

The current `src/cli/prompts/path-inline.ts` is smaller and cleaner than before the TUI extraction, but it still intentionally owns:

- prompt-line composition
- async ghost-refresh policy
- sibling-preview behavior
- prompt lifecycle guards around settling and late async work

That is acceptable because those concerns are still path-prompt-specific.

If further cleanup is needed later, prefer extracting:

- duplicated suggestion-request option assembly
- prompt-local action helpers

before introducing any new generic TUI abstraction.

## Placement Rules For Future Work

- Put reusable raw terminal/session/key/rendering helpers in `src/cli/tui/`
- Put prompt-specific state machines and domain rules in `src/cli/prompts/`
- Do not move filesystem/path suggestion logic into `src/cli/tui/`
- Do not add `src/cli/tui/viewport.ts` until a real preview/table consumer needs it

## Historical Plans

- `docs/plans/plan-2026-12-04-adaptive-cli-presentation.md`
- `docs/plans/archive/plan-2026-03-02-cli-tui-foundation-and-path-inline-refactor.md`
- `docs/plans/archive/plan-2026-03-02-interactive-path-sibling-navigation-and-ghost-preview.md`

## Historical Research

- `docs/researches/research-2026-12-04-adaptive-cli-presentation.md`
- `docs/researches/archive/research-2026-03-02-tabular-data-preview-and-query-scope.md`
- `docs/researches/archive/research-2026-02-28-interactive-large-rename-preview-ux-research.md`
