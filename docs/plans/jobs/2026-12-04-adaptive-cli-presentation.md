---
title: "Adaptive CLI color and Codex waiting indicators"
created-date: 2026-12-04
status: in-progress
agent: codex
---

Implement the [phased plan](../plan-2026-12-04-adaptive-cli-presentation.md) from the [adaptive CLI presentation research](../../researches/research-2026-12-04-adaptive-cli-presentation.md).

| Phase                               | Changes and decisions                                                                                      | Checkpoints                                                | Verification                                                                                                                                                                                                                  | Reviewed range and outcome                                                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 1. Shared palette and version badge | Global theme, menu and diagnostics, [version badges and color guide](../../guides/cli-output-and-color.md) | `affff72b`, `b7802d52`, `e6d14694`, `fb94f88d`, `55a19597` | 2,748 unit and 2,811 managed app cases passed during Phase 1. Routing regressions, build, Node.js 22.23.5 PTY checks, and the live Light and Dark comparison passed. The revised Light badge uses near-white and darker blue. | `1df34993..55a19597` reviewed. Fixed option-value ownership, legacy routing, prompt colors and glyphs, and Light contrast. |
