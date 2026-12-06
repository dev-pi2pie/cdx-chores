---
title: "Adaptive CLI Color and Codex Waiting Indicators"
created-date: 2026-12-04
modified-date: 2026-12-06
status: in-progress
agent: codex
---

## Goal

Keep CLI text legible on light and dark terminals, let users inspect the theme or select a palette, and show a shared waiting indicator during Codex requests.

## Original CLI behavior

`getCliColors` enabled `picocolors` per stream. Diagnostic labels used fixed ANSI colors, and Doctor styled its reports separately. The version badge had a black background and a bright cyan version number. Its product name inherited the terminal foreground, which could be dark on light profiles. [^color-contract] [^renderers]

Plain text is canonical. Stdout and stderr are evaluated independently. `--no-color` or any `NO_COLOR` value, including empty, disables styling. Redirected streams and machine-readable output stay plain. [^color-contract]

Before this rollout, Rename and Data analyzers animated dots during Codex waits. Direct Rename and Markdown PDF authoring used an ASCII spinner and a completion status. The [shared waiting indicator](#shared-waiting-indicator) section describes the replacement.

## Settled Decisions

- Keep `picocolors` for named ANSI colors and emphasis on the supported Node.js baseline.
- Resolve one palette per invocation and apply it on eligible streams. Automatic selection can use Rex’s calling-block declaration, a fixed iTerm2 launch profile, or a Ghostty launch hint or fixed configuration.
- Keep the reported terminal theme and the invocation palette distinct. With neither a theme reading nor supplied background evidence, Doctor shows `Not reported`. An automatic palette without evidence falls back to Dark.
- Give `--version` a Light and Dark badge, each with its own foreground and background.
- Share a Braille indicator across Codex helpers. The indicator draws and clears the animation. The caller owns its label, stream, cancellation, and outcome.

## Background Detection and Node.js Compatibility

Theme inspection gathers evidence about the invoking terminal session. Palette selection remains a separate decision for this invocation.

The `OSC 11` probes explored terminal background RGB. The foreground transport failed shell handoff and remains disabled in the CLI. Node’s `isTTY` identifies terminal streams, and `getColorDepth()` estimates available colors on either background. [^osc] [^node-tty]

Classify the background as Light at an sRGB relative luminance of `sqrt(0.0525) - 0.05` (about 0.17913) or higher, and Dark below it. At this cutoff, pure black and white text have equal contrast. Classify at source precision before rounding for display. `#757575` is Dark and `#767676` is Light. [^contrast]

Node.js `22.23.5` is the minimum. Use its TTY streams and `picocolors` ANSI slots, whose shades depend on the terminal profile. `util.styleText()` gained hex support in Node.js 26.1.0. [^runtime] [^picocolors] [^node-style]

### Signals for Light or Dark

The early design distinguished a declared appearance from measured background brightness. A Light declaration can remain valid over a black background. The table records candidate evidence and its qualification criteria. The shipped collector surfaces the sources in the [collector matrix](#terminal-theme-collector-matrix).

| Source | What an ordinary Node.js reader could access | Evidence needed for this invocation | Role |
| --- | --- | --- | --- |
| Terminal scheme | A pane-bound runtime interface or a supported `CSI ? 996 n` query. The query reply enters the terminal input queue. [^scheme-report] | Bind the reading to the caller. Toggle appearance with RGB fixed, then RGB with appearance fixed. Check that queued keys reach the shell. | Direct if it represents the effective declaration. A brightness-derived reply describes the background. |
| Active profile or app | A documented runtime settings interface accessible to the ordinary process, where available. [^app-appearance] | Read the active profile or app setting for this session on the display host. Verify the inheritance path and absence of a more local override. A config file may describe an unapplied or inactive profile. | Effective declaration when binding and inheritance are proven. A fixed profile can also supply a fresh-pane value when its launch identity and background are verified. |
| Desktop preference | A display-host settings service where supported, such as the XDG Settings portal. [^desktop-preference] | Confirm the current desktop and user session, that the terminal follows the system setting through every applicable layer, and a concrete Light or Dark preference. A remote shell’s own desktop cannot establish this. | Inherited declaration only with the complete chain. |
| Environment and color depth | `process.env` and `getColorDepth()` on a TTY output. [^node-tty] | Environment values can outlive a profile change. TTY depth describes output capability. | A validated launch hint can supply a labeled theme. Color depth is a capability only. |
| Pane background | Fresh sRGB from a pane-bound interface or a qualified `OSC 11` reader. [^osc] | Match the invoking pane, display host and current state. Qualify its transport separately. A scheme computed from this RGB shares its origin. | A verified live background can supply a brightness-based theme when no live scheme is known. Other RGB readings are contextual only. |

An ordinary Node.js CLI must be able to read the source without a terminal-specific tool or custom launcher. Check the display host when the shell runs remotely. Record the underlying setting when two readings share an origin, such as a profile following the desktop. [Live acceptance procedure](#live-acceptance-procedure)

### How Doctor resolves the theme

The shipped inspector uses a supplied background when the programmatic caller provides one. Otherwise it calls the shared collector. The collector tries Rex first and returns the calling block's declared scheme when eligible. The macOS iTerm2 branch attempts the saved launch profile, then returns that outcome. The Ghostty path prefers an eligible launch hint and otherwise tries the calling instance's fixed configuration. A live Rex declaration can report Light over black. A fixed source can describe an unapplied change or an earlier launch setting. [Shared collector](../../src/cli/terminal-theme/collect.ts) · [Doctor action](../../src/cli/actions/doctor.ts)

```mermaid
flowchart TD
    A{"Programmatic background supplied?"}
    A -->|Yes| B["Use supplied evidence if valid"]
    A -->|No| C{"Rex block declares a usable scheme?"}
    C -->|Yes| R["Use Rex block"]
    C -->|No| I{"macOS iTerm2 session?"}
    I -->|Yes| P["Try iTerm2 launch profile"]
    I -->|No| H{"Eligible Ghostty launch hint?"}
    H -->|Yes| G["Use Ghostty launch hint"]
    H -->|No| F["Try Ghostty fixed configuration if eligible"]
    B --> T["Report theme and source, or Not reported"]
    R --> T
    P --> T
    G --> T
    F --> T
    T --> S["Resolve the palette separately, keeping any explicit choice"]
```

### Terminal theme collector matrix

The shipped collector reads the following sources without consuming shell input. The automatic palette falls back to Dark in the absence of usable evidence.

| Terminal and scope         | Theme source                                                                                       | Limits                                                                                                                                                                                                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iTerm2 · launch profile    | `iTerm2 profile` uses the saved background of the fixed profile that launched the shell.           | The profile must match uniquely in the instance’s settings. Paired profiles supply no theme. A session-only color change can leave the saved reading stale. [Profile checks](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#fresh-iterm2-profiles) |
| Ghostty · calling instance | `Ghostty config` uses the saved background of a single fixed theme.                                | Saved changes can reach Doctor before the pane reloads. Paired themes leave the active variant unclear. [Config checks](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-fixed-configuration)                                                |
| Ghostty · shell at launch  | An optional `Ghostty launch hint` supplies Light or Dark and takes priority over the saved config. | A paired theme can supply the wrong hint at launch. An existing shell keeps its hint after reload. [Hint checks](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-launch-hint)                                                               |
| Rex · calling block        | `Rex block` reads the block’s declared `theme.scheme` from its data stream.                        | The pane background can differ from the declared scheme. If the block omits the declaration, this source supplies no theme. [Block stream](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#rex-block-data-stream)                                   |

Foot remained exploratory. The standalone query probe consumed queued keys, and process metadata could identify a window without reporting its scheme. The checked server protocol could switch a client window’s theme without exposing a way to read it. Neither mode supplied a reader for the built CLI. [Foot results](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#foot-window-inspection-without-terminal-input)

For the reader layout under `src/cli/terminal-theme/`, see [Terminal theme readers and file layout](research-2026-12-06-terminal-theme-readers.md).

### Terminal experiment results

#### Early background and environment probes

The foreground prototype sent `OSC 11` for RGB, then a Primary Device Attributes request (`DA1`) with a two-second deadline. The passive TypeScript probe only inspected the environment and output streams. It ran 12 times per terminal across three pane states, Node.js 22.23.5 and 26.13.1, and terminal or redirected stdout. [^osc] [^foreground-query] [TypeScript probe](../../scripts/spikes/adaptive-color-research/passive-theme.ts)

| Terminal | Background observation | Passive readings and limits |
| --- | --- | --- |
| iTerm2 3.7.9 | Both the foreground reader and the session API tracked the white → black → white background with another pane focused. The API returned HTTP 401 to an ordinary CLI. [Authentication](https://iterm2.com/python-api-auth.html) | The window title confirmed each background change. `COLORFGBG` stayed `0;15` and `TERM` stayed `xterm-256color`. |
| Ghostty 1.4.0 | The foreground probe returned Light → Dark → Light. | `COLORFGBG` was unset and `TERM` was `xterm-ghostty`. Peer focus and TTY settings were verified. Effective colors lacked independent confirmation in the passive run. |
| Rex | The foreground probe returned Light → Dark → Light. | `COLORFGBG` was unset and `TERM` was `xterm-256color`. Peer focus and TTY settings were verified. Screen exports showed stage markers but omitted background RGB. [^rex-block] |

All three terminals reported `COLORTERM=truecolor` and 24-bit depth on TTY outputs. Redirected stdout had no TTY depth. For each runtime and output destination, the snapshots were identical across pane states. To repeat, run `node scripts/spikes/adaptive-color-research/passive-theme.ts` before the black override, after it, and after reset. Pass a new filename to save a snapshot with stdout still on the terminal.

#### iTerm2 color-scheme reply

With iTerm2 3.7.9 fixed at Light, a TypeScript probe on Node.js 22.23.5 queried the same pane three times. A separate `OSC 11` reading confirmed its background. The opposite-colored pane had focus before and after each query.

| Calling pane | Background reply | Reply to `CSI ? 996 n` |
| --- | --- | --- |
| White default | `rgb:fffe/ffff/ffff` | `CSI ? 997 ; 2 n` (Light) |
| Black override | `rgb:0000/0000/0000` | `CSI ? 997 ; 1 n` (Dark) |
| Reset to default | `rgb:fffe/ffff/ffff` | `CSI ? 997 ; 2 n` (Light) |

iTerm2 uses its own brightness test for this reply. The black and white results establish that the reply followed the pane in this trial. Agreement with Doctor’s luminance rule across grays and colors remains unverified. A later ordinary-shell trial confirmed that the reader restored terminal settings but consumed queued keys. [iTerm2 3.7.9 scheme implementation](https://github.com/gnachman/iTerm2/blob/v3.7.9/sources/VT100Screen/VT100ScreenMutableState%2BTerminalDelegate.m#L4609-L4614) · [Shell handoff](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#iterm2-ordinary-shell)

#### Fixed-background scheme trials

The TypeScript probe sent `CSI ? 996 n` on terminal stderr and read the reply on stdin. At each step, separate `OSC 10` and `OSC 11` reads confirmed the calling pane’s foreground and background. The Light variant used green text and the Dark variant used magenta. The calling pane stayed black and its focused peer stayed white. [Research reader](../../scripts/spikes/adaptive-color-research/scheme-reader.ts)

| Terminal | How the fixture selected Light → Dark → Light | Scheme reply with terminal / piped stdout |
| --- | --- | --- |
| Ghostty 1.4.0 | Reloaded an isolated configuration with paired variants and switched `window-theme` in the same surface. Foreground readback was green → magenta → green. | `2 → 1 → 2` / `2 → 1 → 2` |
| Rex server 1.0.1, API 31 | Used the terminal block’s `set_theme` with an explicit `scheme`. The block had no owner, so changes applied immediately. Foreground readback was green → magenta → green. The attached session reported the peer focused. | `2 → 1 → 2` / `2 → 1 → 2` |

In both terminals the separate live handoff trial queued `ab` before inspection, then sent `c\n` to a fresh reader. The no-reader control preserved `abc\n`. After the scheme query the reader received only `c\n` with either stdout destination. Terminal settings matched throughout. [Per-terminal results](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence)

A later Rex trial found the applied declaration in the block stream’s `theme.scheme`, including Light over black or with RGB omitted. Rex omitted the field for a brightness-derived answer. The stream preserved queued input and identified the block as the source. Its message carries no upstream profile or client provenance. [Block data stream trial](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#rex-block-data-stream)

#### Foreground reply ownership

A controlled PTY replayed Ghostty and Rex replies and checked what a fresh reader received after the probe exited. Both Node.js versions reproduced the following outcomes. [^handoff-replay]

| Trial | Observation |
| --- | --- |
| Ordered, fragmented replies | The probe measured Light and restored terminal mode. With keys interleaved, it consumed `a` and `b`. Returning them to Node’s buffer with `unshift()` left only the later `z` for the next reader. [^stream-unshift] |
| Earlier caller’s reply | An earlier white RGB and `DA1` pair looked identical to a valid Light reading. The probe reported Light for a black pane. Its delayed reply reached the next reader or competing caller. |
| Missing or late reply | A missing reply yielded `Unknown`. Delayed RGB or `DA1` reached the next reader after exit, including after timeout or interruption. |
| Passive probe control | With either stdout destination, the next reader received exactly the queued bytes `61 62 0a` and the original TTY settings were preserved. |

The active query restored terminal settings but failed shell handoff. Built Doctor keeps it disabled. [Probe evidence](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-21-evidence)

#### Scheme query handoff

A disposable foreground PTY compared the TypeScript `CSI ? 996 n` reader with a process that left input unread. On Node.js 22.23.5 and 26.13.1, the control preserved `abc\n` and the original terminal settings. With a fragmented reply, the reader recognized Light but left only `c\n` for its successor. The successor also received a delayed scheme reply after timeout or interruption. When two requests overlapped, the later caller accepted the earlier Light reply and the earlier caller received Dark. The tested reader fails the shell handoff requirement. [PTY replay](../../scripts/spikes/adaptive-color-research/scheme-handoff.ts)

#### Qualifying a pane RGB source

Use this procedure to qualify a reader that claims to measure pane RGB. The reference value and luminance checks apply to that measurement. Other sources need references for their own claims, such as the active profile’s declared appearance. No tested ordinary-CLI RGB transport has qualified.

1. **Establish access.** Identify the documented interface, how a stock Node.js CLI binds it to the calling pane, and where the reply goes. For example, a terminal-provided local socket or named pipe could be read with Node’s built-in networking if it exposes pane RGB and authorizes the ordinary invocation. Record missing capabilities per terminal. Reopen a TTY candidate only with a concrete change that separates replies from shell keys, including replies arriving after exit.
2. **Check the signal.** In a disposable calling pane, keep appearance fixed at Light and the opposite-colored peer focused. At white, black override, and reset, obtain a separate reference reading with `OSC 11` in the calling pane while the candidate is idle. Finish the reference read before starting the candidate. If the candidate itself uses `OSC 11`, use an independent pane-bound measurement instead. Compare RGB at the precision common to both. White → black → reset must produce Light → Dark → Light when classifying the background luminance. Doctor’s session theme stays Light throughout when a qualified source confirms fixed Light appearance. Then vary appearance while holding RGB fixed. A mismatch fails the source. A missing independent reference leaves it unverified.
3. **Check handoff.** Run the candidate under a controlled PTY with queued keys before, during, and after the read. Exercise success, deadline expiry, and interruption. For a TTY request, also verify foreground ownership and matching stdin and terminal stderr, then inject fragmented, stale, competing, missing, and post-exit replies. Check original terminal settings and the exact bytes received by a fresh process after exit. Lost or reordered keys, a reply accepted by the wrong caller, or any reply byte at the next reader fails the transport. The existing replay is a negative control. [Handoff trials](#foreground-reply-ownership)
4. **Record the verdict.** For each terminal, record the source, pane binding, reference and observed values, shell outcome, runtime and OS. Repeat with terminal and redirected stdout. Exercise missing access and a different display host. Require an unavailable result for unverified evidence and zero TTY writes or mode changes in ineligible sessions. Enable a collector only for the capabilities that pass. Record the RGB result separately from the terminal’s detection and styling acceptance checks.

#### Interactive menu experiment

In synthetic PTY trials, a retained reader handled a split reply and passed through the next key. A reply that arrived after the reader exited reached its successor. The baseline menu opened without a foreground query. Preserving the first prompt's input remained a requirement for any theme reader. [^neovim-probe] [^codex-late-reply] [^raw-session]

## Shipped Implementation

### Shared Palette Resolution

The CLI shares one invocation palette across theme-aware formatters. An explicit `light` or `dark` wins. In `auto`, a usable Rex declaration takes precedence over a programmatically supplied runtime theme. The supplied runtime theme takes precedence over launch sources for styling. Without either, the eligible launch sources can select the palette, with Dark as the final fallback. Stdout and stderr retain independent color eligibility. [^color-contract] [^entry-point] [Palette resolver](../../src/cli/palette.ts)

The Ghostty fallback classifies the saved background of a fixed theme, including a background override. Saving a Dark override selected Dark before the pane reloaded. Doctor credits `Ghostty config` in the terminal-theme row. An automatic palette keeps `ghostty-configuration` as its JSON origin. A paired configuration names both variants and on its own cannot identify which one the pane displays. [Ghostty theme options](https://ghostty.org/docs/config/reference#theme) · [Acceptance checks](../plans/plan-2026-12-04-adaptive-cli-presentation.md#choose-the-auto-palette-from-a-fixed-ghostty-configuration-without-user-setup)

### Interactive Palette Behavior

The first prompt and later menu actions use the invocation palette. Startup collects at most once for styling when it needs an automatic palette and has an eligible stream. Explicit palettes and plain output skip that styling lookup. Standalone Doctor inspects independently, including with explicit palettes and redirected JSON. The built checks exercised queued navigation and shell handoff with the eligible readers. [^raw-session] [Built checks](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence)

### Standalone Doctor Inspector

`doctor --terminal-theme` prints one report on stdout and exits before dependency discovery. Use `--json` for the same evidence in structured form. Combining `--terminal-theme` with `--details` gives a usage error before either view runs. [^doctor]

The inspector accepts a programmatically supplied luminance and optional color string. Ordinary invocations use the [shared collector](#how-doctor-resolves-the-theme). A fresh Ghostty pane with a supported fixed Light theme produces the following report. [Current color guide](../guides/cli-output-and-color.md#inspect-a-terminal-theme)

```text
Terminal theme  Light (Ghostty config)
Palette         Light (auto)
```

With `--color-theme=dark` in the same pane, the second row reads `Palette  Dark (explicit)`. A pane with no usable source shows the fallback and its reason by default.

```text
Terminal theme  Not reported
Detection       Background unavailable
Palette         Dark (fallback)
```

#### Collector result

The collector returns an optional `TerminalThemeReading` with `theme`, `source`, and an optional `paletteOrigin` for the launch sources. It tries the readers in order and returns a single reading. Reader-specific logic handles access, deadlines, and cleanup. Doctor's supplied `terminalBackground` bypasses collection even if its luminance is invalid. [Collector](../../src/cli/terminal-theme/collect.ts) · [Reading type](../../src/cli/terminal-theme/reading.ts) · [Doctor action](../../src/cli/actions/doctor.ts)

The earlier multi-source design explored a common API for concurrent readers, one shared deadline, and a resolver that could compare multiple observations by scope and provenance. The sketch was tested separately from the shipped collector. [Design verification](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#multi-source-design-verification)

```ts
type SchemeScope = "session" | "profile" | "app" | "desktop"

type Reading =
  | { kind: "scheme"; scope: SchemeScope; value: TerminalTheme }
  | { kind: "launch-hint" | "fixed-configuration"; value: TerminalTheme }
  | { kind: "rgb"; channels: readonly [number, number, number] }
  | { kind: "unavailable"; reason: string }

interface Observation {
  source: string
  origin: string
  reading: Reading
}

type ReadTheme = (runtime: CliRuntime, signal: AbortSignal) => Promise<Observation>
```

#### Resolve and render

Both renderers use the same report. For supplied background evidence, Doctor accepts luminance in [0, 1], classifies it at the cutoff above, and preserves any color string supplied with it. The collector's terminal readings leave `backgroundColor` null, including when a saved fixed background determined the scheme. A candidate live transport must pass the [pane RGB checks](#qualifying-a-pane-rgb-source) before it can qualify. [^contrast]

A known theme has a source and a null reason. When the supplied value or terminal reading is unavailable, text shows `Not reported` and `Background unavailable`. JSON keeps `theme: "unknown"`, `source: null`, and `reason: "Background unavailable"`. The palette is resolved independently. Its text origin is `auto`, `explicit`, or `fallback`. JSON preserves origins such as `detected`, `ghostty-configuration`, `ghostty-launch-hint`, and `iterm2-profile`. A flag changes only the palette. [Report formatter](../../src/cli/doctor/terminal-theme.ts) · [Palette resolver](../../src/cli/palette.ts)

#### Resolver decision table

The earlier multi-source design tested precedence from session through profile, app, and desktop. It grouped observations by origin, invalidated conflicting declarations, and compared independently qualified sources without relying on reader completion order. The shipped inspector uses the ordered collector. [Collector behavior](#how-doctor-resolves-the-theme) · [Synthetic model verification](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#multi-source-design-verification)

The model compared independent RGB readings at 8-bit display precision and omitted the color on disagreement. The report's `source` credited the theme determination.

The source names below are fixture labels. Scheme observations are current and bound to the session unless a row says otherwise. A dash denotes a null JSON field and an omitted text row. `Unknown` in the Theme column is the JSON value `unknown`, displayed as `Not reported` in text. The last two columns describe the palette decision. Text labels ordinary automatic selections `auto`. JSON keeps the specific palette origin.

| Inputs | Theme | Source | Background color | Auto palette | Explicit Dark palette |
| --- | --- | --- | --- | --- | --- |
| Session Light alone | Light | Session | — | Light (detected) | Dark (explicit) |
| Session Light, black RGB | Light | Session | #000000 | Light (detected) | Dark (explicit) |
| Independent Session Dark and Profile Dark | Dark | Session | — | Dark (detected) | Dark (explicit) |
| Profile Light follows Desktop Light (one origin) | Light | Profile | — | Light (detected) | Dark (explicit) |
| Two session readers Alpha and Beta agree on Dark | Dark | Alpha | — | Dark (detected) | Dark (explicit) |
| Independently qualified Session Dark and App Light observations | Dark | Session | — | Dark (detected) | Dark (explicit) |
| Session readers disagree, desktop says Light | Unknown | — | — | Dark (fallback) | Dark (explicit) |
| Profile and desktop disagree about the same inherited setting | Unknown | — | — | Dark (fallback) | Dark (explicit) |
| Session reader times out, verified inherited Desktop Light | Light | Desktop | — | Light (detected) | Dark (explicit) |
| Verified live black background and a reply derived from it | Dark | Pane background | #000000 | Dark (detected) | Dark (explicit) |
| Session Light with conflicting black and white RGB | Light | Session | — | Light (detected) | Dark (explicit) |
| Session Light, two 16-bit RGB readings with red 0x8000 and 0x8001 (green and blue zero) | Light | Session | #800000 | Light (detected) | Dark (explicit) |
| Same readings with red 0x7fff and 0x8000 | Light | Session | — | Light (detected) | Dark (explicit) |
| Programmatic Dark preference, fixed Ghostty Light configuration | Light | Ghostty config | — | Dark (detected, supplied by caller) | Dark (explicit) |
| Fixed Ghostty Light configuration alone | Light | Ghostty config | — | Light (from fixed config) | Dark (explicit) |
| Opted-in Ghostty Light launch hint alone | Light | Ghostty launch hint | — | Light (Ghostty launch hint) | Dark (explicit) |
| Ghostty Dark launch hint with fixed Light configuration | Dark | Ghostty launch hint | — | Dark (Ghostty launch hint) | Dark (explicit) |
| Session Dark with a Ghostty Light launch hint | Dark | Session | — | Dark (detected) | Dark (explicit) |
| Other discovery hints alone, wrong-host preference, or no observations | Unknown | — | — | Dark (fallback) | Dark (explicit) |

For an explicit Light palette the final column becomes Light (explicit) throughout. The last few rows show how the design carried forward the existing separation of reported evidence and palette selection.

#### Fresh-pane acceptance procedure

Start a Light pane and a separate Dark pane on the supported Node.js baseline. A new CLI process in an old pane still inherits that pane’s launch values. Confirm the selected setting independently, keep a peer focused and run the built checks for Doctor text and JSON, visible automatic styling and exact input handoff. Record whether the source is available by default or needs an opt-in. Use a nondefault profile when verifying profile lookup. Compare missing or ambiguous sources with the Dark fallback. [Built CLI checklist](../plans/plan-2026-12-04-adaptive-cli-presentation.md#verify-fresh-panes-in-the-built-cli)

#### Live acceptance procedure

Use these additional checks when claiming that a source follows changes in an existing session.

Use a disposable calling session on the supported Node.js baseline with a second pane focused. Run built `doctor --terminal-theme` from the ordinary shell. Reference tools may arrange or observe the test. Their credentials, measurements and settings must never be supplied to Doctor.

| Candidate claim | Independent reference and control |
| --- | --- |
| Effective session scheme | Inspect the calling session’s applied appearance through a separate UI or readback. Select Light → Dark → Light with pane RGB held fixed. A reply that follows only a background override cannot pass this test. |
| Active profile or app | Identify the active profile or app setting for this session independently. Exercise a local override, then restore inheritance. Confirm scope, theme and credited source in each state. |
| Inherited desktop appearance | Verify the display host’s current preference and the session’s full inheritance path independently. Toggle the desktop, then pin a terminal override and toggle the desktop again. A CLI-host-only reading over SSH is unavailable. |
| Optional RGB | Use the independent [pane RGB reference](#qualifying-a-pane-rgb-source). With appearance pinned to Light, apply a black background then reset it. Expect Light throughout with the measured color at each step. A qualified scheme without an eligible RGB source must still yield Light, null JSON color and no text color row. |

For each live-reader candidate, capture the calling-session identity and source reference before and after each reading while an opposite-colored peer has focus. Run both text and JSON with stdout on the terminal and redirected. Compare the theme, credited source, measured color, reason, and palette with the claim tested by that candidate. A missing independent reference leaves the capability unverified. Keep synthetic cases distinct from live observations. The [historical resolver table](#resolver-decision-table) records the additional cases tested in the multi-source model.

For handoff, first run a no-reader control in the same PTY. Record the original terminal settings and inject known key bytes before, during, and after inspection. On success, timeout, and interruption, start a fresh reader after Doctor exits. Require the same bytes, in order and exactly once, original terminal settings, and zero leaked reply bytes. Deliver late replies after exit under a bounded observation window. Exercise stale and competing replies against distinct callers. A control with altered settings invalidates the trial. In the live shell, queue a known line without executing it as a command, verify the successor reads it verbatim, and compare settings before and after. Record terminal version, OS, runtime, revision, reference, result and any failed handoff separately for each terminal.

### Version Badge

The early `--version` route resolves global options and prepares the palette for eligible stdout before formatting the badge. Automatic selection uses the shared reader order and Dark fallback. An explicit palette or plain output skips the styling lookup. [^entry-point]

The Dark badge uses `bgBlack`, a `whiteBright` product name, and a `cyanBright` version. The Light badge uses a near-white fill, a bold dark name, and a darker blue version in bold italic, with fixed RGB, 256-color equivalents, or inverse video according to color depth. The fixed colors avoid relying on the profile's bright-white slot, which rendered gray in a Light trial. [^renderers] [^picocolors] [^terminal-palettes] [^contrast]

### Diagnostic Palette

Target 4.5:1 for ordinary-size labels. The samples use Windows Terminal’s Campbell, One Half Dark, Solarized Dark, Tango Dark, One Half Light, Solarized Light, Tango Light, and VSCode Light Modern palettes. On Light, standard yellow and cyan reached at most 3.11:1 and 3.52:1, respectively. In Solarized Dark, bright red reached 3.26:1, and brightening yellow reduced contrast from 4.68:1 to 3.37:1. [^terminal-palettes] [^contrast]

| Diagnostic role | Dark palette | Light palette | Default Dark fallback |
| --------------- | ------------------------------------ | ------------------------------------- | ------------------------------------------- |
| Error           | Bold `whiteBright`                   | Bold `black`                          | Bold terminal foreground                    |
| Warning         | Underlined regular `yellow`          | Underlined `black`                    | Underlined terminal foreground              |
| Notice          | Regular `cyan`                       | Regular `black`                       | Terminal foreground                         |

The selected slots reached at least 4.68:1 on the four sampled Dark profiles and 5.74:1 on the four Light profiles, including bold-as-bright Light errors. The `auto` fallback uses the terminal foreground for diagnostic labels when the palette origin is `fallback`. Paired styles such as the version badge use their full Dark pairing. Label text always identifies the role. [^color-contract] [^picocolors] [^terminal-palettes]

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

`startWaitingIndicator()` takes a stream and label. It uses the Braille sequence from the research runner, starting at 250 ms on an eligible TTY and advancing every 100 ms. The shared terminal block and width helpers fit and clear the line after resize. An optional presenter-supplied accent styles the line when color is eligible. An unstyled TTY can still animate. The caller's presenter controls plain output on redirected streams. [Waiting indicator](../../src/cli/tui/waiting-indicator.ts) · [^terminal-block] [^color-contract] [^research-runner]

The Codex presenters start the delay at the helper call after local preparation, input, and consent. An uninterrupted wait has one first-frame deadline. Label changes preserve the deadline, and the first frame uses the latest label while that session remains active. The caller owns cancellation and stops the indicator before a result, fallback, error, or prompt. `stop()` is idempotent and removes the timer and resize listener. [^analyzer-status] [^codex-progress]

The analyzer presenter clears visible preparation at the handoff, including header mapping’s `Inspecting shaped source`. Interactive Rename clears sampling status and prints grouped findings before calling Codex. A wait that stops before its first frame issues no cursor controls. A fast direct presenter can still print its normal TTY outcome, such as Rename’s `fallback` line. [^analyzer-status] [^data-waits] [^rename-wait] [^rename-progress-test]

| Presenter       | Caller                                                                 | When the wait starts or changes                              | What follows the wait                                                                                          |
| --------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Analyzer status | Interactive Rename cleanup                                             | Codex suggests cleanup after filename grouping.              | Suggestions or manual settings. [^rename-wait]                                                                 |
| Analyzer status | Data Query, header mapping, source-shape suggestions, and stack review | Codex drafts SQL or recommendations.                         | Draft, review prompt, or failure diagnostic. [^data-waits]                                                     |
| Codex progress  | Direct Rename Codex analyzer                                           | Codex analyzes rename evidence.                              | `done`, `fallback`, or `error` on a TTY. [^rename-direct] [^codex-progress]                                    |
| Codex progress  | Markdown PDF Profile and Template helpers, direct and interactive      | Codex prepares a candidate.                                  | Outcome before review or artifact output. [^pdf-waits]                                                         |
| Codex progress  | Markdown PDF Project helper, direct and interactive                    | Consecutive Profile and Template requests share one session. | Outcome before summary or review. A replacement request after revision gets a fresh delay. [^pdf-project-wait] |

Ordinary `md to-pdf` uses Pandoc and WeasyPrint. Progress there can describe document rendering. [^pdf-render]

### Existing Waiting and Progress Displays

| Surface                                 | Shipped behavior                                                                                                                                                                                                                                                                              |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `codex-bench`                           | The existing presenter reuses the glyphs. Stderr shows trial position and elapsed time immediately. Braille appears after 250 ms when the row has room. First matching text ends the animation and sets `Streaming`. Progress clears before the report, including JSON. [^benchmark-progress] |
| Interactive Markdown PDF font discovery | `Keep waiting for installed fonts` uses the shared session. It preserves the original discovery deadline and clears before search or custom input. The continued wait stays quiet when redirected. [^font-discovery-wait]                                                                     |
| Interactive Markdown PDF font search    | Inquirer continues to own its loading prefix and uses its own Braille frames. [^font-search-wait]                                                                                                                                                                                             |
| `video frames`, direct and interactive  | The presenter reuses the glyphs at its own cadence. It retains counters, elapsed time, pause, controls, and plain redirected logs. It clears before the next prompt or result. [^frame-progress]                                                                                              |

GIF keeps the static palette-generation and rendering messages. Local Markdown PDF Profile signal collection keeps its preparation status. Both remain outside the animation rollout. [^gif-progress] [^pdf-profile-preparation]

## Reproducing the Research Checks

Build before running the manual terminal spikes. The palette check uses pinned values offline. [^research-runner] [^bun-pty]

```sh
bun run build
bun scripts/spikes/adaptive-color-research.mjs
bun scripts/spikes/adaptive-color-research.mjs pty
bun scripts/spikes/adaptive-color-research.mjs handoff
bun scripts/spikes/adaptive-color-research.mjs startup
bun scripts/spikes/adaptive-color-research/scheme-handoff.ts
bun scripts/spikes/adaptive-color-research.mjs version
node scripts/spikes/adaptive-color-research.mjs palette
```

Set `CDX_RESEARCH_NODE` to choose a Node.js runtime. The handoff check verifies foreground ownership and compares terminal settings before and after exit.

The scheme replay requires a Unix PTY, `stty` and Python 3 for the process-group assertion. It prints the shell handoff verdict for each trial. Pass `--require-clean` to exit unsuccessfully when the reader fails handoff.

The opt-in `startup` spike uses a disposable Unix PTY and silent local socket to check the built version fallback, queued menu navigation and interruption during collection. Regular application tests cover palette routing with injected streams.

For the Ghostty launch-hint check, run `node scripts/spikes/adaptive-color-research/ghostty-launch-hint.ts --prepare` from the repository root. This prints the disposable directory containing the paired theme files and a Dark starting configuration. Use `--prepare fixed` for the directly selected theme control. Launch a separate Ghostty instance with `--config-default-files=false --config-file=<directory>/config`. Run the same Node script without arguments in its original pane. Copy `light.config` over `config` in the disposable directory, reload that instance, and repeat the read in the original pane and a new split. The JSON identifies the surface and its inherited hint. [Observed readings and handoff](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-launch-hint)

The version check simulates a startup wait. Each value is the median spawn-to-exit time over 15 PTY runs.

| Node.js | No preload | Near-zero wait | 100 ms wait |
| ------- | ---------- | -------------- | ----------- |
| 22.23.5 | 179 ms     | 180 ms         | 287 ms      |
| 26.13.1 | 183 ms     | 185 ms         | 294 ms      |

## Verification Record

- Palette and Doctor evidence covers stream eligibility, overrides, Dark fallback, plain JSON, and terminal-specific appearance and handoff checks. [Palette and Doctor evidence](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-1-evidence) · [Terminal checks](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence)
- Waiting-indicator evidence covers the deadline, resize, cleanup, fast waits, redirection, and shared Project sessions across helper calls. [Indicator evidence](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-3-evidence) · [Analyzer evidence](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-4-evidence) · [Codex presenter evidence](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-5-evidence)
- Follow-on progress and guide validation cover benchmark first-text handoff, font discovery, frame export, and the built CLI examples. [Progress evidence](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-6-evidence) · [Guide verification](../plans/jobs/2026-12-04-adaptive-cli-presentation.md#phase-7-evidence)

## Related Plans

- [Adaptive CLI color and Codex waiting indicators](../plans/plan-2026-12-04-adaptive-cli-presentation.md)
- [CLI diagnostic color contract](../plans/plan-2026-08-21-cli-diagnostic-color-contract.md), which established stream eligibility and canonical text.

[^color-contract]: [CLI Output And Color](../guides/cli-output-and-color.md) and [shared color eligibility](../../src/cli/colors.ts).

[^renderers]: [Diagnostic labels](../../src/cli/diagnostic-color.ts), [Doctor report rendering](../../src/cli/doctor/render.ts), and [version formatting](../../src/cli/program/version.ts).

[^scheme-report]: [Color-scheme query, replies and Ghostty adoption](https://contour-terminal.org/vt-extensions/color-palette-update-notifications/) and [iTerm2 release notes for DSR 996/997](https://iterm2.com/downloads.html).

[^app-appearance]: [iTerm2 global variables](https://iterm2.com/documentation-variables.html#global-context), [Ghostty theme selection](https://ghostty.org/docs/config/reference#theme), and [Rex appearance settings](https://www.superlogical.com/rex/docs/reference/mac-settings).

[^desktop-preference]: [XDG Settings portal color scheme](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Settings.html) defines Light, Dark, and no preference.

[^terminal-palettes]: [Windows Terminal profile defaults](https://learn.microsoft.com/en-us/windows/terminal/customize-settings/profile-appearance#color-scheme), [bundled ANSI palettes at revision `5f7dc28`](https://github.com/microsoft/terminal/blob/5f7dc283013152f89bfb76950515c33f45157ad7/src/cascadia/TerminalSettingsModel/defaults.json), and [intense text formatting](https://learn.microsoft.com/en-us/windows/terminal/customize-settings/profile-appearance#intense-text-formatting).

[^foreground-query]: Lip Gloss v2.1.1 is the reference for the [query order, parser, and deadline](https://github.com/charmbracelet/lipgloss/blob/v2.1.1/terminal.go#L12-L46) and [terminal mode restoration](https://github.com/charmbracelet/lipgloss/blob/v2.1.1/query.go#L11-L25).

[^handoff-replay]: [Foreground reply and keystroke trials](../../scripts/spikes/adaptive-color-research/handoff.mjs) and [probe and successor processes](../../scripts/spikes/adaptive-color-research/handoff-fixture.mjs).

[^stream-unshift]: [Node.js readable stream buffering](https://nodejs.org/api/stream.html#readableunshiftchunk-encoding).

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

[^pdf-render]: [Markdown PDF rendering and the Codex helper choice](../guides/markdown-pdf-usage.md).

[^benchmark-progress]: [Benchmark progress presenter](../../src/cli/codex-bench/progress.ts) and [command output and cleanup](../../src/cli/commands/codex-bench.ts).

[^font-discovery-wait]: [Interactive font discovery and wait selection](../../src/cli/interactive/markdown/font-hints/service.ts).

[^font-search-wait]: [Font search prompt](../../src/cli/interactive/markdown/font-hints/search-prompt.ts), [Inquirer search loading prefix](https://github.com/SBoudrias/Inquirer.js/blob/6570b8e4d5e33a00dad2b55fa5f5fa5d148a245b/packages/search/src/index.ts#L127-L130), and [default spinner frames](https://github.com/SBoudrias/Inquirer.js/blob/6570b8e4d5e33a00dad2b55fa5f5fa5d148a245b/packages/core/src/lib/theme.ts#L185-L190).

[^frame-progress]: [Video frame progress presenter](../../src/cli/actions/video-frames-progress.ts) and [Interactive operation and controls](../../src/cli/interactive/video-frames/operation.ts).

[^gif-progress]: [GIF palette generation and rendering](../../src/cli/actions/video.ts).

[^pdf-profile-preparation]: [Markdown PDF Profile signal collection and orchestration](../../src/cli/markdown-pdf/profile-codex/prepare.ts).
