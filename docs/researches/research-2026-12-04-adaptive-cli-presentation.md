---
title: "Adaptive CLI Color and Codex Waiting Indicators"
created-date: 2026-12-04
modified-date: 2026-12-04
status: in-progress
agent: codex
---

## Goal

Keep CLI text legible on light and dark terminals, let users inspect the theme or select a palette, and show a shared waiting indicator during Codex requests.

## Original CLI behavior

`getCliColors` enabled `picocolors` per stream. Diagnostic labels used fixed ANSI colors, and Doctor styled its reports separately. The version badge had a black background and a bright cyan version number. Its product name inherited the terminal foreground, which could be dark on light profiles. [^color-contract] [^renderers]

Plain text is canonical. Stdout and stderr are evaluated independently. `--no-color` or any `NO_COLOR` value, including empty, disables styling. Redirected streams and machine-readable output stay plain. [^color-contract]

Rename and Data analyzers animate dots during Codex waits. Direct Rename and Markdown PDF authoring use an ASCII spinner with a completion status. [^analyzer-status] [^codex-progress]

## Settled Decisions

- Keep `picocolors` for named ANSI colors and emphasis on the supported Node.js baseline.
- Add global `--color-theme=auto|light|dark`, defaulting to `auto`. Resolve one palette per invocation and apply it only on eligible streams.
- Add `doctor --terminal-theme` with text and JSON output. Report the terminal theme, including `Unknown`, and the invocation’s palette and origin. Reserve live queries for this command after the shell handoff checks pass.
- In Ghostty, Rex, and iTerm2, Light and Dark describe the calling pane’s effective background when Doctor runs. A Light appearance with a program-set black background must report Dark. Resetting that override in a pane with a white default must report Light. Exact RGB is optional.
- Give `--version` a Light and Dark badge, each with its own foreground and background.
- Share a Braille indicator across Codex helpers. The indicator draws and clears the animation. The caller owns its label, stream, cancellation, and outcome.

Windows Terminal defaults to the dark Campbell scheme and also ships Tango Light for comparison. [^terminal-palettes]

## Background Detection and Node.js Compatibility

Keep background measurement separate from palette selection so the shared resolver can use evidence from any supported lookup.

`OSC 11` can return the terminal’s background RGB. Node’s `isTTY` identifies terminal streams, and `getColorDepth()` estimates available colors on either background. [^osc] [^node-tty]

Classify the background as Light at an sRGB relative luminance of `sqrt(0.0525) - 0.05` (about 0.17913) or higher, and Dark below it. At this cutoff, pure black and white text have equal contrast. Classify at source precision before rounding for display. `#757575` is Dark and `#767676` is Light. [^contrast]

Node.js `22.23.5` is the minimum. Use its TTY streams and `picocolors` ANSI slots, whose shades depend on the terminal profile. `util.styleText()` gained hex support in Node.js 26.1.0. [^runtime] [^picocolors] [^node-style]

## Implementation Direction

### Shared Palette Resolution

Standard commands and the interactive menu use the same resolver. An explicit `light` or `dark` takes effect immediately. `auto` uses available background evidence and falls back to Dark when it is missing. Apply the palette per eligible stream, starting with Doctor text, shared diagnostics, and the version badge. [^color-contract] [^entry-point]

### Interactive Palette Behavior

Open the menu immediately with the shared palette and existing prompt input flow. The menu sends no terminal background query. [^raw-session]

### Standalone Doctor Inspector

`doctor --terminal-theme` prints one report on stdout and exits before dependency discovery. Use `--json` for the same evidence in structured form. Combining `--terminal-theme` with `--details` gives a usage error before either view runs. [^doctor]

Doctor currently leaves the terminal input untouched and reports `Unknown` with a reason. With a qualified measurement, it can report the theme and source even when exact RGB is unavailable. In that case, omit the text color row and return `backgroundColor: null` in JSON. Palette selection is independent of the measurement. [^doctor]

When a session has no usable background source, the text Detection row and JSON `reason` field give the same explanation.

```text
$ cdx-chores doctor --terminal-theme
Terminal theme               Unknown
Detection                    Background unavailable
Palette for this invocation  Dark (fallback)
```

### Detecting the Calling Pane’s Background

The candidate uses one foreground query over standard terminal I/O in ordinary iTerm2, Ghostty, and Rex panes, without AppleScript, terminal-specific tools, or a custom launcher. Classify the pane’s background at invocation time using the shared luminance cutoff. Each terminal needs its own built-Doctor pass on macOS. [Luminance cutoff](#background-detection-and-nodejs-compatibility)

#### Foreground Background Probe

The Node.js prototype entered raw mode, sent `OSC 11` for the background RGB, then sent a Primary Device Attributes request (`DA1`, `CSI c`). It read through the `DA1` response or until the two-second deadline, then restored terminal mode. The [handoff results](#foreground-probe-results-in-ghostty-and-rex) leave one open question for the shared query: how can a short-lived command preserve queued keys and keep its late replies out of the shell after exit? [^foreground-query]

Foreground ownership and matching stdin to the terminal writer are prerequisites for this experiment. A background job can inherit both descriptors. Even in the foreground, typed keystrokes and terminal replies share the same input queue. [^node-tty]

The prototype treated a complete RGB response followed by a complete `DA1` response as a candidate measurement. `DA1` carries no request identifier. Even with ordered delivery, an earlier client’s pending RGB and `DA1` can arrive before the probe’s own pair.

Restoring raw mode settings cannot recover keys already consumed by a read. A local timeout can end the reader while replies are still pending. Qualification requires a fresh reader on the same TTY to receive only the expected keystrokes after Doctor exits, including after timeout or interruption. A competing client must also receive its own reply. [^research-runner] [^codex-late-reply]

##### Foreground probe results in Ghostty and Rex

A one-off Node.js 22 prototype ran as a foreground command in ordinary disposable Ghostty 1.4.0 and local Rex shell panes. It sent `OSC 11` followed by `DA1` with a two-second deadline. Both terminals returned RGB before `DA1` for all three readings in the same pane. Changing the background from `#f7e4d1` to `#15283b` and back produced Light → Dark → Light. The commands restored terminal mode and returned to the shell. The original Ghostty windows and Rex sessions were preserved.

For the handoff checks, a controlled inner PTY replayed the replies captured from each real terminal. The probe used a 300 ms test deadline. A separate reader started on the same PTY after the probe exited and compared its complete input with the expected keystrokes. Late, missing, and reordered replies below were harness controls.

| Case                          | Result with replies from each terminal                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordered, split replies        | The probe measured Light. The next reader received exactly the input sent after exit.                                                                         |
| Keystrokes around `DA1`       | The probe measured Light but consumed `a` before the replies and `b` in the same read as the final `DA1`. The next reader missed both keystrokes.             |
| RGB delayed until after `DA1` | The probe returned `Unknown` at `DA1`. After exit, the next reader received the held RGB frame before the keystrokes.                                         |
| On-time RGB with late `DA1`   | The probe timed out and returned `Unknown`. After exit, the next reader received the held `DA1` frame before the keystrokes.                                  |
| Missing RGB or missing `DA1`  | In separate runs the harness withheld one reply for the whole check. Both returned `Unknown`, and the next reader received exactly the input sent after exit. |
| Earlier client's reply pair   | The probe accepted the earlier Light pair while its own Dark pair was held. The next reader received both frames from the probe's own query.                  |
| Typed Ctrl-C in raw mode      | The probe exited with status 130. The next reader received exactly the input sent after exit.                                                                 |

The original terminal settings were restored in every case. This foreground prototype measured live backgrounds in both terminals and failed the shell handoff acceptance checks. The built Doctor keeps active probing disabled.

In iTerm2, an independent `OSC 11` reader measured white → black → reset to white in the calling session while another pane held focus. That reader had already exited when the shell handoff test began. Handoff with an active query remains open in all three terminals.

Earlier terminal-specific experiments used AppleScript in Terminal.app and iTerm2. The Ghostty and Rex interfaces examined exposed pane identity or rendered content without a live background reading. Those results are historical controls. [^ghostty-background] [^rex-block]

#### Foreground reply ownership

In a controlled macOS PTY, the same Node.js probe received a white RGB reply followed by `DA1` in two runs. In the first run both replies belonged to the probe. In the second they belonged to an earlier caller, and the driver held the probe’s own black reply pair until after exit. The probe saw identical bytes and reported Light in both runs. The fresh reader received the withheld black pair. When the earlier caller resumed its own read first, it received that black pair instead of its white pair. Neither reply identifies the request that produced it. [^osc] [^handoff-replay]

The probe separated typed `a` and `b` from fragmented replies, read both back from Node’s stream buffer, and put them back with `unshift()` before exiting. The next process received only the later `z`. A one-byte read in the control left `a` in the kernel input queue, and the next process received `az`. All query trials matched the original terminal settings after the probe and reader exited. In the one-byte control, macOS set its pending-input flag. [^stream-unshift] [^handoff-replay]

Node.js 22.23.5 and 26.13.1 reproduced these results. Delaying either reply past exit also delivered it to the next reader, including after a timeout or typed interrupt. A bounded foreground read of this untagged exchange cannot distinguish the two ownership histories or take responsibility for a reply delivered after exit. Built Doctor keeps this query disabled.

#### iTerm2 session API on macOS

In iTerm2 3.7.9, an authenticated Python API client selected the calling pane using the session ID supplied by the process inside it. That pane started with a white background, wrote an `OSC 11` black override to stdout, then wrote `OSC 111` to reset it. A second pane held focus and showed black → white → black. After each output marker appeared, the client checked focus and read both panes over the API socket. Both `async_get_variable("colors.background")` and `async_get_profile().background_color` returned white → black → white for the calling pane and the inverse for the focused pane. The live variable represented black and white as 16-bit-per-channel Display P3 hex strings. [iTerm2 session API](https://iterm2.com/python-api/session.html#iterm2.Session.async_get_variable) · [Live color variables in 3.7.9](https://github.com/gnachman/iTerm2/blob/v3.7.9/sources/PTYSession/iTermColorScopeVariables.swift)

The fixture ran in a disposable iTerm2 instance. Its script launcher supplied the API credential, and the client refused AppleScript authentication. Both pane processes used `/dev/null` for stdin. After each marker they compared the terminal settings on their stdout TTY with the initial `tcgetattr` reading. All comparisons matched. The calling pane’s process had no inherited API cookie. This gives a macOS reference measurement for testing a portable detector. Ordinary CLI authentication, queued-key handoff and the Ghostty and Rex checks remain open. [iTerm2 API authentication](https://iterm2.com/python-api-auth.html)

#### Ordinary Node.js process in iTerm2

Fresh Node.js processes in the same iTerm2 3.7.9 pane inspected three inherited environment variables and the color depth of their output streams. The pane had a white default. Its shell wrote an `OSC 11` black override and then an `OSC 111` reset. For an independent reference, the disposable profile displayed `\(currentTab.currentSession.colors.background)` in its window title. A macOS observer confirmed each title before the shell launched the probe. The probe itself used only Node.js APIs. [TypeScript probe](../../scripts/spikes/adaptive-color-research/passive-theme.ts) · [Node.js TTY color depth](https://nodejs.org/docs/latest-v22.x/api/tty.html#writestreamgetcolordepthenv)

| Pane state | iTerm2 reference | `COLORFGBG` | `TERM` | `COLORTERM` | Terminal stderr color depth |
| --- | --- | --- | --- | --- | --- |
| White default | `p3#ffffffffffff` | `0;15` | `xterm-256color` | `truecolor` | 24 |
| Black override | `p3#000000000000` | `0;15` | `xterm-256color` | `truecolor` | 24 |
| Reset to white | `p3#ffffffffffff` | `0;15` | `xterm-256color` | `truecolor` | 24 |

Node.js 22.23.5 and 26.13.1 each produced these results with terminal and redirected stdout. Across the 12 invocations, stdout reported 24-bit capability on the terminal and no TTY color depth when redirected. None of the sampled signals distinguished the black pane from the white pane. A separate Node.js client in the same ordinary shell had a session ID and no inherited API cookie or key. The enabled, normally authenticated iTerm2 API returned HTTP 401 to its credential-free connection request. Neither client used Python, AppleScript or a terminal input read. [iTerm2 API authentication](https://iterm2.com/python-api-auth.html)

To repeat the passive comparison, start a disposable pane with a white default. Run `node scripts/spikes/adaptive-color-research/passive-theme.ts` before the override, after `printf '\033]11;#000000\007'` switches the pane to black, and after `printf '\033]111\007'` restores white. Give the probe a new output filename to save the snapshot while keeping stdout on the terminal.

In separate controlled PTY trials on both Node versions and with both stdout destinations, the passive probe preserved the terminal settings and a fresh reader received all three previously queued bytes (`61 62 0a`). These trials establish input preservation for this probe. A portable live background measurement remains open.

#### Ordinary Node.js process in Ghostty

In a disposable Ghostty 1.4.0 split on macOS, the calling pane started with a configured white default, wrote a black background override, then reset it. The peer wrote black → white → black. A macOS accessibility observer checked the active window and focused split before and after each group of readings. The peer held focus at all six checks. Both pane processes had stdin connected to `/dev/null` and retained their initial TTY settings. The fixture issued no terminal queries. The effective colors were not independently observed in this run.

The unchanged probe ran 12 times across Node.js 22.23.5 and 26.13.1, with stdout on the terminal and redirected at each stage. All three snapshots matched for each runtime and output destination. `TERM` was `xterm-ghostty`, `COLORTERM` was `truecolor`, and `COLORFGBG` was unset. Terminal streams reported 24-bit capability and redirected stdout had no TTY color depth. The probe produced no Light or Dark reading. [TypeScript probe](../../scripts/spikes/adaptive-color-research/passive-theme.ts)

#### Ordinary Node.js process in Rex

In a disposable split in the connected macOS Rex app’s session, the fixture requested a white default for the calling pane, wrote a black override, then reset it. The peer wrote black → white → black. Before and after each group of readings, Rex reported the peer as the focused block in the active window and its screen exports contained both panes’ stage markers. The HTML and VT exports did not report the effective background RGB. The fixture issued no terminal queries, read no shell input and preserved both panes’ TTY settings. The effective colors remain unconfirmed in this run. [Rex block methods](https://www.superlogical.com/rex/docs/automate/server-api#block-methods)

The same probe ran 12 times using both Node.js versions and stdout destinations. All three snapshots matched for each combination. `TERM` was `xterm-256color`, `COLORTERM` was `truecolor`, and `COLORFGBG` was unset. Terminal streams reported 24-bit capability and redirected stdout had no TTY color depth. The probe produced no Light or Dark reading. [TypeScript probe](../../scripts/spikes/adaptive-color-research/passive-theme.ts)

### Version Badge

Keep standalone `--version` on the fast path with the shared palette rules and no lookup. Resolve the global option before formatting the label. The current formatter runs before Commander parses arguments. [^entry-point]

For Dark, use `bgBlack`, a `whiteBright` product name, and a `cyanBright` version. For Light, use a near-white fill, a bold dark name, and a darker blue version in bold italic. Use fixed RGB when available, 256-color equivalents on indexed terminals, and inverse video on lower-color terminals. A live light profile rendered the standard bright-white slot gray, so the Light badge uses fixed colors where supported. [^renderers] [^picocolors] [^terminal-palettes] [^contrast]

### Diagnostic Palette

Target 4.5:1 for ordinary-size labels. The samples use Windows Terminal’s Campbell, One Half Dark, Solarized Dark, Tango Dark, One Half Light, Solarized Light, Tango Light, and VSCode Light Modern palettes. On Light, standard yellow and cyan reached at most 3.11:1 and 3.52:1, respectively. In Solarized Dark, bright red reached 3.26:1, and brightening yellow reduced contrast from 4.68:1 to 3.37:1. [^terminal-palettes] [^contrast]

| Diagnostic role | Detected or explicitly selected Dark | Detected or explicitly selected Light | `auto` fallback on an unmeasured background |
| --------------- | ------------------------------------ | ------------------------------------- | ------------------------------------------- |
| Error           | Bold `whiteBright`                   | Bold `black`                          | Bold terminal foreground                    |
| Warning         | Underlined regular `yellow`          | Underlined `black`                    | Underlined terminal foreground              |
| Notice          | Regular `cyan`                       | Regular `black`                       | Terminal foreground                         |

The proposed slots reach at least 4.68:1 on the four sampled Dark profiles and 5.74:1 on the four Light profiles, including bold-as-bright Light errors. The `auto` fallback uses the terminal foreground for labels on an unmeasured background. Paired styles such as the version badge use their full Dark pairing. Label text always identifies the role. [^color-contract] [^picocolors] [^terminal-palettes]

### Doctor Report Palette

Compact and detailed Doctor reports use the terminal foreground for values. The original detailed report printed the Node.js version in standard white, which matched the `#FAFAFA` background on One Half Light. [^renderers] [^terminal-palettes]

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

| Surface                                 | Current feedback                                                                                                          | Adoption direction                                                                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `codex-bench`                           | Stderr shows trial position, elapsed time, and the switch from `Waiting for text` to `Streaming`.                         | Animate until first text. The presenter owns counts, streaming state, and redirected output. Clear before the report, including JSON. [^benchmark-progress] |
| Interactive Markdown PDF font discovery | `Keep waiting for installed fonts` shows a temporary stderr message.                                                      | Use the indicator until font search or custom input opens. The workflow owns the deadline and fallback. [^font-discovery-wait]                              |
| Interactive Markdown PDF font search    | Inquirer already uses the same Braille frames during longer searches or validation.                                       | Let the prompt draw its own loading prefix. [^font-search-wait]                                                                                             |
| `video frames`, direct and interactive  | An ASCII spinner shows the current operation, elapsed time, and frame counts, with interactive pause and cancel controls. | Reuse frames in the existing presenter, which owns counters, controls, and logs. [^frame-progress]                                                          |
| `video gif`                             | Static messages mark palette generation and rendering.                                                                    | Consider a transient label for palette generation and another for rendering. The command owns both messages and the output path. [^gif-progress]            |
| Markdown PDF Profile signal collection  | `Collecting Markdown PDF profile signals...` marks local preparation.                                                     | If useful, label that local wait and hand off to the Codex indicator at the helper call. [^pdf-profile-preparation]                                         |

## Reproducing the Research Checks

The research runner uses Bun to host an isolated PTY and Node.js to run the fixture and built CLI. Build before the full suite or version check. The palette check uses pinned values offline. [^research-runner] [^bun-pty]

```sh
bun run build
bun scripts/spikes/adaptive-color-research.mjs
bun scripts/spikes/adaptive-color-research.mjs pty
bun scripts/spikes/adaptive-color-research.mjs handoff
bun scripts/spikes/adaptive-color-research.mjs version
node scripts/spikes/adaptive-color-research.mjs palette
```

Set `CDX_RESEARCH_NODE` to choose Node.js for the PTY checks. The `handoff` replay uses POSIX `stty` to compare terminal settings and Python 3 to verify that the Node probe belongs to its terminal’s foreground process group. The version check demonstrates the delayed Braille indicator, which clears before results, on failure, and on Ctrl+C.

Both synthetic handoff outcomes reproduced on the Node.js versions below. Each `--version` result is the median spawn-to-exit time over 15 PTY runs. A preload timer simulates startup waiting on the existing build.

| Node.js | No preload | Near-zero wait | 100 ms wait |
| ------- | ---------- | -------------- | ----------- |
| 22.23.5 | 179 ms     | 180 ms         | 287 ms      |
| 26.13.1 | 183 ms     | 185 ms         | 294 ms      |

### Interactive Background Query Experiment

In the synthetic PTY, a retained reader consumed a split reply and passed through the next keystroke. In a separate case, a late reply reached the next reader after the probing process exited. A 100 ms palette decision deadline remains a candidate for a separate interactive proposal. Replies can arrive after it. [^research-runner] [^neovim-probe] [^codex-late-reply]

If a later change enables active probing in the menu, exercise both transitions with a full or split reply pending. [^raw-session]

- Press Escape immediately from the first menu. Verify terminal mode restoration and zero reply bytes at the next reader.
- Open a second prompt immediately. Verify it receives only the genuine keystrokes, in order.

## Evidence To Collect

- Qualify reply ownership and byte-for-byte shell handoff in a controlled PTY. Then verify the built query and shell handoff independently in iTerm2, Ghostty, and Rex. [Terminal acceptance checklist](../plans/plan-2026-12-04-adaptive-cli-presentation.md)
- Check the neighboring grays through the qualified query and verify the reported palette belongs to that invocation.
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

[^foreground-query]: Lip Gloss v2.1.1 is the reference for the [query order, parser, and deadline](https://github.com/charmbracelet/lipgloss/blob/v2.1.1/terminal.go#L12-L46) and [terminal mode restoration](https://github.com/charmbracelet/lipgloss/blob/v2.1.1/query.go#L11-L25).

[^handoff-replay]: [Foreground reply and keystroke trials](../../scripts/spikes/adaptive-color-research/handoff.mjs) and [probe and successor processes](../../scripts/spikes/adaptive-color-research/handoff-fixture.mjs).

[^stream-unshift]: [Node.js readable stream buffering](https://nodejs.org/api/stream.html#readableunshiftchunk-encoding).

[^ghostty-background]: [Ghostty’s macOS scripting dictionary](https://ghostty.org/docs/features/applescript) and [libghostty effective and default colors](https://lib.ghostty.org/vt/guide-colors.html).

[^rex-block]: [Rex server block methods](https://www.superlogical.com/rex/docs/automate/server-api#block-methods) and [terminal block operations](https://www.superlogical.com/rex/docs/reference/lua).

[^osc]: [xterm control sequences](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html), dynamic text background color query.

[^node-tty]: [Node.js TTY streams](https://nodejs.org/api/tty.html) and [color depth](https://nodejs.org/api/tty.html#writestreamgetcolordepthenv).

[^runtime]: [Package manifest](../../package.json).

[^picocolors]: [picocolors ANSI formatters](https://github.com/alexeyraspopov/picocolors/blob/main/picocolors.js).

[^contrast]: [W3C relative-luminance contrast calculation](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html#dfn-contrast-ratio).

[^node-style]: [Node.js `util.styleText` version history](https://nodejs.org/api/util.html#utilstyletextformat-text-options).

[^entry-point]: [CLI entry point and global option normalization](../../src/command.ts).

[^raw-session]: [Interactive raw terminal session](../../src/cli/tui/raw-session.ts) and [menu input](../../src/cli/interactive/menu-prompt.ts).

[^doctor]: [Doctor command registration](../../src/cli/commands/index.ts) and [Doctor action](../../src/cli/actions/doctor.ts).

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

[^pdf-project-wait]: [Project Profile and Template orchestration](../../src/cli/markdown-pdf/project-codex/prepared.ts) and [Interactive Codex progress presenter](../../src/cli/interactive/markdown/codex-progress.ts).

[^pdf-project-revision-test]: [Interactive Markdown PDF page-information revision tests](../../test/markdown-pdf/interactive/codex-authoring/page-information-lifecycle.app.test.ts).

[^pdf-render]: [Markdown PDF rendering and the Codex helper choice](../guides/markdown-pdf-usage.md).

[^benchmark-progress]: [Benchmark progress presenter](../../src/cli/codex-bench/progress.ts) and [command output and cleanup](../../src/cli/commands/codex-bench.ts).

[^font-discovery-wait]: [Interactive font discovery and wait selection](../../src/cli/interactive/markdown/font-hints/service.ts).

[^font-search-wait]: [Font search prompt](../../src/cli/interactive/markdown/font-hints/search-prompt.ts), [Inquirer search loading prefix](https://github.com/SBoudrias/Inquirer.js/blob/6570b8e4d5e33a00dad2b55fa5f5fa5d148a245b/packages/search/src/index.ts#L127-L130), and [default spinner frames](https://github.com/SBoudrias/Inquirer.js/blob/6570b8e4d5e33a00dad2b55fa5f5fa5d148a245b/packages/core/src/lib/theme.ts#L185-L190).

[^frame-progress]: [Video frame progress presenter](../../src/cli/actions/video-frames-progress.ts) and [Interactive operation and controls](../../src/cli/interactive/video-frames/operation.ts).

[^gif-progress]: [GIF palette generation and rendering](../../src/cli/actions/video.ts).

[^pdf-profile-preparation]: [Markdown PDF Profile signal collection and orchestration](../../src/cli/markdown-pdf/profile-codex/prepare.ts).
