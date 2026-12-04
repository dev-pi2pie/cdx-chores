---
title: "Adaptive CLI Color and Codex Waiting Indicators"
created-date: 2026-12-04
modified-date: 2026-12-04
status: draft
agent: codex
---

## Goal

Keep CLI text legible on light and dark terminals, let users inspect the theme or select a palette, and show a shared waiting indicator during Codex requests.

## Current Behavior

`getCliColors` enables `picocolors` per stream. Diagnostic labels use fixed ANSI colors, and Doctor styles its reports separately. The version badge has a black background and a bright cyan version number. Its product name inherits the terminal foreground, which can be dark on light profiles. [^color-contract] [^renderers]

Plain text is canonical. Stdout and stderr are evaluated independently. `--no-color` or any `NO_COLOR` value, including empty, disables styling. Redirected streams and machine-readable output stay plain. [^color-contract]

Rename and Data analyzers animate dots during Codex waits. Direct Rename and Markdown PDF authoring use an ASCII spinner with a completion status. [^analyzer-status] [^codex-progress]

## Settled Decisions

- Keep `picocolors` for named ANSI colors and emphasis on the supported Node.js baseline.
- Add global `--color-theme=auto|light|dark`, defaulting to `auto`. Resolve one palette per invocation and apply it only on eligible streams.
- Add `doctor --terminal-theme` with text and JSON output. Report the terminal theme, including `Unknown`, and the invocation’s palette and origin. In the first rollout, inspect the calling Terminal.app tab only during this command.
- Give `--version` a Light and Dark badge, each with its own foreground and background.
- Share a Braille indicator across Codex helpers. The indicator draws and clears the animation. The caller owns its label, stream, cancellation, and outcome.

Windows Terminal defaults to the dark Campbell scheme and also ships Tango Light for comparison. [^terminal-palettes]

## Background Detection and Node.js Compatibility

Lip Gloss v2 separates background detection from palette selection. Use that split for the CLI’s shared resolver and renderers. [^lipgloss]

`OSC 11` can return the terminal’s background RGB. Node’s `isTTY` identifies terminal streams, and `getColorDepth()` estimates available colors on either background. [^osc] [^node-tty]

Classify the background as Light at an sRGB relative luminance of `sqrt(0.0525) - 0.05` (about 0.17913) or higher, and Dark below it. At this cutoff, pure black and white text have equal contrast. Classify at source precision before rounding for display. `#757575` is Dark and `#767676` is Light. [^contrast]

tmux exposes the pane background through `pane_bg`. A maintainer discussion also documents how `OSC 11` replies used client colors cached at attach time. [^tmux-background-reference]

Node.js `22.23.5` is the minimum. Use its TTY streams and `picocolors` ANSI slots, whose shades depend on the terminal profile. `util.styleText()` gained hex support in Node.js 26.1.0. [^runtime] [^picocolors] [^node-style]

## Implementation Direction

### Shared Palette Resolution

Standard commands and the interactive menu use the same resolver. An explicit `light` or `dark` takes effect immediately. `auto` uses available background evidence and falls back to Dark when it is missing. Apply the palette per eligible stream, starting with Doctor text, shared diagnostics, and the version badge. [^color-contract] [^entry-point]

### Interactive Palette Behavior

Open the menu immediately with the shared palette and existing prompt input flow. The menu sends no terminal background query. [^raw-session]

### Standalone Doctor Inspector

For `doctor --terminal-theme`, return the inspection report and exit before dependency discovery. For a direct Terminal.app session, use `tty` on stdin to find the invoking tab’s device. Through `osascript`, match that device and read `background color` from the tab’s `current settings`, even when another tab has focus. Normalize the three 16-bit channels and report `Terminal.app tab settings` as the source. The scripting dictionary and an offline AppleScript compile confirm the lookup shape. [^doctor] [^apple-terminal]

Accept `--terminal-theme` alone or with `--json`. Combining it with `--details` gives a usage error before either report runs. [^doctor]

The lookup returns via subprocess output, leaving shell input untouched. A missing TTY, unmatched tab, unavailable source, denied automation access, or lookup failure yields a valid `Unknown` result with a reason. In `auto`, that selects the Dark fallback. [^apple-terminal] [^codex-late-reply]

A session with no usable source would produce this report.

```text
$ cdx-chores doctor --terminal-theme
Terminal theme               Unknown
Detection                    No usable background source for this session
Palette for this invocation  Dark (fallback)
```

Reserve stdout for the report. Text and JSON include the available background color and source, plus the invocation’s palette and origin. Doctor can show `Light (detected)` while a fresh `--version` in the same tab uses `Dark (fallback)` when it has no evidence. [^doctor] [^entry-point]

### Version Badge

Keep standalone `--version` on the fast path with the shared palette rules and no lookup. Resolve the global option before formatting the label. The current formatter runs before Commander parses arguments. [^entry-point]

For Dark, use `bgBlack`, a `whiteBright` product name, and a `cyanBright` version. For Light, use a near-white fill, dark name, and darker blue version. Use fixed RGB when available, 256-color equivalents on indexed terminals, and inverse video on lower-color terminals. Bold the name and underline the version. A live light profile rendered the standard bright-white slot gray, so the Light badge uses fixed colors where supported. [^renderers] [^picocolors] [^terminal-palettes] [^contrast]

### Diagnostic Palette

Target 4.5:1 for ordinary-size labels. The samples use Windows Terminal’s Campbell, One Half Dark, Solarized Dark, Tango Dark, One Half Light, Solarized Light, Tango Light, and VSCode Light Modern palettes. On Light, standard yellow and cyan reached at most 3.11:1 and 3.52:1, respectively. In Solarized Dark, bright red reached 3.26:1, and brightening yellow reduced contrast from 4.68:1 to 3.37:1. [^terminal-palettes] [^contrast]

| Diagnostic role | Detected or explicitly selected Dark | Detected or explicitly selected Light | `auto` fallback on an unmeasured background |
| --------------- | ------------------------------------ | ------------------------------------- | ------------------------------------------- |
| Error           | Bold `whiteBright`                   | Bold `black`                          | Bold terminal foreground                    |
| Warning         | Underlined regular `yellow`          | Underlined `black`                    | Underlined terminal foreground              |
| Notice          | Regular `cyan`                       | Regular `black`                       | Terminal foreground                         |

The proposed slots reach at least 4.68:1 on the four sampled Dark profiles and 5.74:1 on the four Light profiles, including bold-as-bright Light errors. The `auto` fallback uses the terminal foreground for labels on an unmeasured background. Paired styles such as the version badge use their full Dark pairing. Label text always identifies the role. [^color-contract] [^picocolors] [^terminal-palettes]

### Doctor Report Palette

Apply these roles to compact and detailed Doctor reports. The current detailed Node.js value uses standard white, which matches the `#FAFAFA` background on One Half Light. [^renderers] [^terminal-palettes]

| Doctor report role                                                      | Treatment                                                                                       |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Report or section heading and field label                               | Bold terminal foreground in every palette.                                                      |
| Value, version, detail, or remediation body                             | Regular terminal foreground. In `available (v1.2)`, apply the status style to `available` only. |
| Ready, available, installed, satisfied, supported, or met               | Regular terminal foreground.                                                                    |
| Limited, unknown, unverified, or unsupported, and `recommended` actions | Diagnostic Warning style.                                                                       |
| Unavailable, missing, or failed, and required actions                   | Diagnostic Error style.                                                                         |

### Shared Waiting Indicator

Add a waiting indicator under `src/cli/tui` that takes a stream and label. On eligible TTYs, draw Braille frames about every 100 ms once a wait reaches 250 ms. Reuse the terminal block renderer and width helpers to fit and clear the line after resize. Default to the terminal foreground and use a palette accent only when styling is eligible and an accent is available. Existing presenters handle plain status messages on redirected streams. [^terminal-block] [^color-contract] [^research-runner]

Start the 250 ms delay at the Codex helper call. An uninterrupted wait uses one session and one first-frame deadline. Label updates preserve that deadline, and the first frame uses the latest label. The caller stops the indicator through idempotent cleanup before showing a result, fallback, error, or prompt. [^analyzer-status] [^codex-progress]

Complete input, consent, and local preparation before starting the wait. When another prompt intervenes, clear the indicator before opening it and start a fresh 250 ms delay at the next helper call. Markdown PDF Project’s uninterrupted Profile and Template calls share a session and update its label. [^pdf-waits] [^pdf-project-wait]

Clear any visible preparation line before starting the delay, including Data header mapping’s `Inspecting shaped source`. Interactive Rename already clears sampling status and prints grouped findings before calling Codex. [^analyzer-status] [^data-waits] [^rename-wait]

If the wait ends during the delay, cancel the pending frame and leave the cursor alone. Indicator cleanup writes cursor controls only after drawing a frame. A short wait still gets the direct presenter’s usual newline-terminated TTY outcome, such as Rename’s `fallback` line. [^codex-progress] [^rename-progress-test]

| Proposed adoption order        | Caller                                                                 | When to animate                                                | What follows the wait                                      |
| ------------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| Analyzer integration           | Interactive Rename cleanup                                             | Codex suggests cleanup after filename grouping.                | Suggestions or manual settings. [^rename-wait]             |
| Analyzer integration           | Data Query, header mapping, source-shape suggestions, and stack review | Codex drafts SQL or recommendations.                           | Draft, review prompt, or failure diagnostic. [^data-waits] |
| Progress presenter integration | Direct Rename Codex analyzer                                           | Codex analyzes rename evidence.                                | `done` or `fallback`. [^rename-direct] [^codex-progress]   |
| Progress presenter integration | Markdown PDF Profile and Template helpers, direct and interactive      | Codex prepares a candidate.                                    | Outcome before review or artifact output. [^pdf-waits]     |
| Progress presenter integration | Markdown PDF Project helper, direct and interactive                    | Profile and Template requests update the label in one session. | Outcome before review or export. [^pdf-project-wait]       |

Ordinary `md to-pdf` uses Pandoc and WeasyPrint. Progress there can describe document rendering. [^pdf-render]

### Existing Waiting and Progress Displays

After the Codex helper rollout, adopt the shared animation in `codex-bench` first. [^benchmark-progress]

| Surface                                 | Current feedback                                                                                                | Adoption direction                                                                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `codex-bench`                           | Stderr shows trial position, elapsed time, and the switch from `Waiting for text` to `Streaming`.               | Animate until first text. The presenter owns counts, streaming state, and redirected output. Clear before the report, including JSON. [^benchmark-progress] |
| Interactive Markdown PDF font discovery | `Keep waiting for installed fonts` shows a temporary stderr message.                                            | Use the indicator until font search or custom input opens. The workflow owns the deadline and fallback. [^font-discovery-wait]                              |
| Interactive Markdown PDF font search    | Inquirer already uses the same Braille frames during longer searches or validation.                             | Let the prompt draw its own loading prefix. [^font-search-wait]                                                                                             |
| `video frames`, direct and interactive  | An ASCII spinner accompanies phase, elapsed time, and frame counts, with interactive pause and cancel controls. | Reuse frames in the existing presenter, which owns counters, controls, and logs. [^frame-progress]                                                          |
| `video gif`                             | Static messages mark palette generation and rendering.                                                          | Consider a transient label for each FFmpeg phase. The command owns phase messages and the output path. [^gif-progress]                                      |
| Markdown PDF Profile signal collection  | `Collecting Markdown PDF profile signals...` marks local preparation.                                           | If useful, label that local wait and hand off to the Codex indicator at the helper call. [^pdf-profile-preparation]                                         |

## Reproducing the Research Checks

The research runner uses Bun to host an isolated PTY and Node.js to run the fixture and built CLI. Build before the full suite or version check. The palette check uses pinned values offline. [^research-runner] [^bun-pty]

```sh
bun run build
bun scripts/spikes/adaptive-color-research.mjs
bun scripts/spikes/adaptive-color-research.mjs pty
bun scripts/spikes/adaptive-color-research.mjs version
node scripts/spikes/adaptive-color-research.mjs palette
```

Set `CDX_RESEARCH_NODE` to choose Node.js for the PTY checks. The version check demonstrates the delayed Braille indicator, which clears before results, on failure, and on Ctrl+C.

Both synthetic handoff outcomes reproduced on the Node.js versions below. Each `--version` result is the median spawn-to-exit time over 15 PTY runs. A preload timer simulates startup waiting on the existing build.

| Node.js | No preload | Near-zero wait | 100 ms wait |
| ------- | ---------- | -------------- | ----------- |
| 22.23.5 | 179 ms     | 180 ms         | 287 ms      |
| 26.13.1 | 183 ms     | 185 ms         | 294 ms      |

### Interactive Background Query Experiment

In the synthetic PTY, a retained reader consumed a split reply and passed through the next keystroke. In a separate case, a late reply reached the next reader after the probing process exited. A 100 ms palette decision deadline remains a candidate for active probing. Replies can arrive after it. [^research-runner] [^neovim-probe] [^codex-late-reply]

Real-menu handoff tests are required only if active probing is enabled. Exercise both transitions with a full or split reply pending. [^raw-session]

- Press Escape immediately from the first menu. Verify terminal mode restoration and zero reply bytes at the next reader.
- Open a second prompt immediately. Verify it receives only the genuine keystrokes, in order.

## Evidence To Collect

- Check the Terminal.app lookup on light and dark profiles with another tab in focus. Verify the calling tab’s color and source, `Unknown` when the lookup fails, and untouched shell input.
- Test equality directly at the luminance cutoff and pass `#757575` and `#767676` through Doctor’s source. Verify the palette belongs to the invocation.
- In the shared resolver tests, check that omitted and explicit `auto` agree, detected Light and Dark select their palettes, missing evidence falls back to Dark, explicit overrides win, and invalid values give a usage error.
- Run one parity check with identical supplied Light evidence in `auto`. A standard subcommand and interactive launch both select Light, and the menu sends no background query.
- Check stdout and stderr independently with piped stdin, redirected output, `--no-color`, and empty `NO_COLOR`. Check that inspector JSON parses, `--terminal-theme --details` gives a usage error, and stripping styling recovers canonical text.
- Render Doctor headings, states, and values on light and unknown backgrounds. Check bold-as-bright profiles, the Light badge, and a fresh `--version` on a light terminal with default `auto`. Both the name and version must be readable on the Dark fallback badge.
- With synthetic Codex responses, check the appearance delay, resize, interruption, redirection, and cleanup before results, fallback, errors, and prompts. Fast Data header mapping clears its preparation line without a spinner frame. A fast Direct Rename fallback prints its outcome without cursor controls.
- In interactive Project, finish Profile and start Template within 250 ms of the Profile call. Keep Template pending and verify the first frame shows its label at the original deadline. Check cleanup before review. [^pdf-project-wait]
- Run the Project header-text revision with a nonempty Codex intent and the real presenter. Hold the revision prompt open past 250 ms without a spinner, then accept consent and keep the synthetic replacement request pending past 250 ms. Verify that the first frame appears only after a fresh 250 ms from the replacement helper call. [^pdf-project-revision-test]
- For follow-up adoption, check that the benchmark stops the waiting animation and shows `Streaming` at first text, then clears the line before JSON output. Check that font discovery clears its line before the next prompt.

## Related Plans

- [Adaptive CLI color and Codex waiting indicators](../plans/plan-2026-12-04-adaptive-cli-presentation.md)
- [CLI diagnostic color contract](../plans/plan-2026-08-21-cli-diagnostic-color-contract.md), which established stream eligibility and canonical text.

[^color-contract]: [CLI Output And Color](../guides/cli-output-and-color.md) and [shared color eligibility](../../src/cli/colors.ts).

[^renderers]: [Diagnostic labels](../../src/cli/diagnostic-color.ts), [Doctor report rendering](../../src/cli/doctor/render.ts), and [version formatting](../../src/cli/program/version.ts).

[^terminal-palettes]: [Windows Terminal profile defaults](https://learn.microsoft.com/en-us/windows/terminal/customize-settings/profile-appearance#color-scheme), [bundled ANSI palettes at revision `5f7dc28`](https://github.com/microsoft/terminal/blob/5f7dc283013152f89bfb76950515c33f45157ad7/src/cascadia/TerminalSettingsModel/defaults.json), and [intense text formatting](https://learn.microsoft.com/en-us/windows/terminal/customize-settings/profile-appearance#intense-text-formatting).

[^lipgloss]: [Lip Gloss v2 background detection and adaptive colors](https://github.com/charmbracelet/lipgloss/discussions/506).

[^osc]: [xterm control sequences](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html), dynamic text background color query.

[^tmux-background-reference]: [tmux pane background implementation](https://github.com/tmux/tmux/blob/master/format.c#L1082-L1093) and [maintainer discussion of cached client colors](https://github.com/tmux/tmux/issues/3582).

[^node-tty]: [Node.js TTY streams](https://nodejs.org/api/tty.html) and [color depth](https://nodejs.org/api/tty.html#writestreamgetcolordepthenv).

[^runtime]: [Package manifest](../../package.json).

[^picocolors]: [picocolors ANSI formatters](https://github.com/alexeyraspopov/picocolors/blob/main/picocolors.js).

[^contrast]: [W3C relative-luminance contrast calculation](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html#dfn-contrast-ratio).

[^node-style]: [Node.js `util.styleText` version history](https://nodejs.org/api/util.html#utilstyletextformat-text-options).

[^entry-point]: [CLI entry point and global option normalization](../../src/command.ts).

[^raw-session]: [Interactive raw terminal session](../../src/cli/tui/raw-session.ts) and [menu input](../../src/cli/interactive/menu-prompt.ts).

[^doctor]: [Doctor command registration](../../src/cli/commands/index.ts) and [Doctor action](../../src/cli/actions/doctor.ts).

[^apple-terminal]: [Terminal.app scripting dictionary and osascript](https://support.apple.com/en-om/guide/terminal/trml1003/mac) and [AppleScript RGB color conversion](https://developer.apple.com/library/archive/documentation/LanguagesUtilities/Conceptual/MacAutomationScriptingGuide/ConvertRGBtoHTMLColor.html).

[^neovim-probe]: [Neovim background probe and startup deadline](https://github.com/neovim/neovim/blob/master/runtime/lua/vim/_core/defaults.lua).

[^codex-late-reply]: [Codex reports of OSC replies crossing the startup deadline](https://github.com/openai/codex/issues/23489).

[^bun-pty]: [Bun child-process PTY and reusable terminals](https://bun.com/docs/runtime/child-process#terminal-pty-support).

[^analyzer-status]: [Shared analyzer status and waiting animation](../../src/cli/interactive/analyzer-status.ts).

[^codex-progress]: [Direct Codex progress presenter](../../src/cli/actions/codex-progress.ts).

[^research-runner]: [Research runner and version waiting indicator](../../scripts/spikes/adaptive-color-research.mjs).

[^terminal-block]: [Reflowing terminal block renderer](../../src/cli/tui/reflowing-block.ts) and [terminal display width helpers](../../src/cli/text-display-width.ts).

[^rename-wait]: [Interactive Rename cleanup status lifecycle](../../src/cli/interactive/rename-cleanup/codex-suggestion.ts).

[^rename-direct]: [Direct Rename analyzer progress](../../src/cli/actions/rename/codex/progress.ts).

[^rename-progress-test]: [Direct Rename progress output tests](../../test/rename/presentation/analyzer-progress.app.test.ts).

[^data-waits]: [Data Query drafting](../../src/cli/actions/data-query-codex.ts), [header mapping](../../src/cli/data-workflows/header-mapping-flow.ts), [source-shape suggestions](../../src/cli/actions/data-extract/source-shape.ts), and [stack review](../../src/cli/interactive/data/stack/codex-review.ts).

[^pdf-waits]: [Profile orchestration](../../src/cli/markdown-pdf/profile-codex/orchestration.ts), [Template preparation](../../src/cli/markdown-pdf/template-codex/prepare.ts), and [Interactive page information and request planning](../../src/cli/interactive/markdown/codex-page-information-preparation.ts).

[^pdf-project-wait]: [Project phase orchestration](../../src/cli/markdown-pdf/project-codex/prepared.ts) and [Interactive Codex progress presenter](../../src/cli/interactive/markdown/codex-progress.ts).

[^pdf-project-revision-test]: [Interactive Markdown PDF page-information revision tests](../../test/markdown-pdf/interactive/codex-authoring/page-information-lifecycle.app.test.ts).

[^pdf-render]: [Markdown PDF rendering and the Codex helper choice](../guides/markdown-pdf-usage.md).

[^benchmark-progress]: [Benchmark progress presenter](../../src/cli/codex-bench/progress.ts) and [command output and cleanup](../../src/cli/commands/codex-bench.ts).

[^font-discovery-wait]: [Interactive font discovery and wait selection](../../src/cli/interactive/markdown/font-hints/service.ts).

[^font-search-wait]: [Font search prompt](../../src/cli/interactive/markdown/font-hints/search-prompt.ts), [Inquirer search loading prefix](https://github.com/SBoudrias/Inquirer.js/blob/6570b8e4d5e33a00dad2b55fa5f5fa5d148a245b/packages/search/src/index.ts#L127-L130), and [default spinner frames](https://github.com/SBoudrias/Inquirer.js/blob/6570b8e4d5e33a00dad2b55fa5f5fa5d148a245b/packages/core/src/lib/theme.ts#L185-L190).

[^frame-progress]: [Video frame progress presenter](../../src/cli/actions/video-frames-progress.ts) and [Interactive operation and controls](../../src/cli/interactive/video-frames/operation.ts).

[^gif-progress]: [GIF conversion phases](../../src/cli/actions/video.ts).

[^pdf-profile-preparation]: [Markdown PDF Profile signal collection and orchestration](../../src/cli/markdown-pdf/profile-codex/prepare.ts).
