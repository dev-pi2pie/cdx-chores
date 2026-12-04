---
title: "Adaptive CLI color and Codex waiting indicators"
created-date: 2026-12-04
status: in-progress
agent: codex
---

Implement the [phased plan](../plan-2026-12-04-adaptive-cli-presentation.md) from the [adaptive CLI presentation research](../../researches/research-2026-12-04-adaptive-cli-presentation.md).

| Phase                               | Changes and decisions                                                                                   | Checkpoints                        | Verification                                                                                                                                                                                                                                                            | Reviewed range and outcome                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1. Shared palette and version badge | Global theme, menu and diagnostics, version badges, [color guide](../../guides/cli-output-and-color.md) | `affff72b`, `b7802d52`, `e6d14694` | 2,748 unit, 192 focused app, 47 routing rechecks, and 32 badge rechecks passed. Node.js 22.23.5 build smoke and live terminal capture checked the badge colors. A light profile mapped the fixed bright-white slot to gray. The revised Light badge uses inverse video. | `1df34993..e6d14694` re-reviewed after fixing routing and prompt findings. Inverse badge review pending. |
