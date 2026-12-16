---
title: "Adaptive CLI color and Codex waiting indicators"
created-date: 2026-12-04
modified-date: 2026-12-06
status: completed
agent: codex
---

Built Doctor, automatic styling and shell handoff passed in fresh Light and Dark panes for Ghostty and iTerm2. For Rex, the fresh app-owned Light run and the Light → Dark → Light run in a separate CLI-owned shell together close the checkpoint. [Terminal verification checklist](../plan-2026-12-04-adaptive-cli-presentation.md#verify-fresh-panes-in-the-built-cli)

| Phase                                              | Changes and decisions                                                                                                                 | Checkpoints                                                            | Verification                                                                                                                                  | Reviewed range and outcome                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 1. Palette and version badge                       | Shared Light and Dark palettes, global option, readable badges                                                                        | `affff72b`, `b7802d52`, `e6d14694`, `fb94f88d`, `55a19597`, `26dd9a10` | 2,748 unit and 2,811 app cases, Node.js PTY and live badge checks                                                                             | `1df34993..26dd9a10` · No remaining findings        |
| 2. Doctor inspection and styling                   | Standalone report, palette origin, and compact and detailed report styles                                                             | `93219416`, `7713bdb2`, `08ebe2ea`, `2304b39f`                         | Build, 2,757 unit and 2,820 application cases, built Node.js PTY                                                                              | `26dd9a10..fe477dc4` reviewed after fixes           |
| 2.1. Fallback and early probes                     | Fallback verified. Foreground query disabled after handoff failed.                                                                    | `2b69282e`, `c60c182b`, `f9bf2634`, `eb660535`                         | Built text and JSON, controlled PTY, disposable panes                                                                                         | [Review ranges and results](#phase-21-evidence)     |
| 2.2. Inspector standard and collector design       | Effective session scheme, optional RGB, scoped readers and deterministic resolution                                                   | [Design checkpoints](#multi-source-design-verification)                | TypeScript sketch, 14 resolver rows, 21 focused tests, built fallback and PTY replay                                                          | `3834198f..44cea0f7` · No remaining design findings |
| 2.3. Fresh-pane theme detection and shared styling | Accept live, launch-hint and fixed-configuration sources with a named origin. Dark is the automatic fallback.                         | [Candidate results](#phase-23-evidence)                                | Ghostty, iTerm2 and Rex passed. [Rex Dark coverage](#rex-shared-styling-control)                                                              | [Reader review ranges](#phase-23-evidence)          |
| 2.4. Shared terminal theme readers                 | Startup and Doctor share the same reader directory.                                                                                   | [Reader layout](#terminal-theme-reader-layout)                         | Packaged ESM and CommonJS, source replays and built CLI handoff                                                                               | Refactor and spike review ranges below              |
| 3. Reusable waiting indicator                      | Delayed Braille frames, one session deadline, width-aware redraw and idempotent cleanup                                               | `4b762c58`                                                             | 24 focused cases, 2,754 managed unit cases, build, lint, scoped types and format, Node.js PTY and pipe captures. [Details](#phase-3-evidence) | `f5a0855e..4b762c58` · Code and test review passed  |
| 4. Analyzer integration                            | Interactive Rename and the Data analyzers share request-scoped waits. Cleanup precedes review and recovery output.                    | `099b3d5a`                                                             | 2,758 managed unit and 2,816 managed application cases, Node.js PTY and pipe captures. [Details](#phase-4-evidence)                           | `e516c349..099b3d5a` · Code and test review passed  |
| 5. Progress presenter integration                  | Direct Rename and Markdown PDF Codex presenters use delayed Braille. Project shares one session and writes one aggregate TTY outcome. | `517ca9db`                                                             | 2,758 managed unit and 2,824 managed application cases, Node.js PTY and pipe captures. [Details](#phase-5-evidence)                           | `7128a9e2..517ca9db` · Code and test review passed  |
| 6. Follow-on progress displays                     | Benchmark first-text handoff, installed-font wait, and video frame progress use shared Braille frames.                                | `11e995bc`                                                             | 2,762 managed unit and 2,825 managed application cases, built Node.js PTY. [Details](#phase-6-evidence)                                       | [Checkpoint ranges](#phase-6-evidence)              |
| 7. Docs validation                                 | Contributor guidance, command guides, research reconciliation, and lifecycle closeout.                                                | `4496ae19`, `18f04d23`, `83ce2359`                                     | [Verification](#phase-7-evidence)                                                                                                             | [Reviewed sections](#documentation-closeout)        |

## Phase 1 evidence

- Standard commands and the menu selected the same palette. PTY and live checks confirmed the Light badge styling and the Dark fallback for `--version`. [CLI color guide](../../guides/cli-output-and-color.md)
- Review fixes preserved flag-shaped subcommand values, legacy flag routing, and prompt colors and glyphs. The rename regression intercepts the action and verifies that `--color-theme=light` reaches it as the prefix while `--dry-run` remains enabled. [Palette routing tests](../../../test/cli-foundations/color/palette-routing.app.test.ts)

## Phase 2 evidence

At `fe477dc4`, routing tests covered supplied evidence, plain JSON, the `--details` conflict, and zero dependency-inspector calls. That revision also checked invalid luminance and the palette reported for a programmatically supplied Light theme. Built Doctor honored an explicit Dark override. Rex’s light profile measured 5.74:1 contrast for error text with bold-as-bright. [Doctor routing tests](../../../test/doctor/commands/routing.app.test.ts) · [Palette routing tests](../../../test/cli-foundations/color/palette-routing.app.test.ts)

## Phase 2.1 evidence

**Foreground query.** The Ghostty and Rex prototypes returned Light → Dark → Light. The initial research was reviewed in `26dd9a10..ccbd91f9`. Review of `bc8e4697..2cce22b0` found a missing foreground-process-group assertion. After the fix, 11 PTY trials per runtime on Node.js 22.23.5 and 26.13.1 demonstrated key loss, stale RGB, and replies reaching the next reader. Re-review of `bc8e4697..2b69282e` found no remaining issues. [Handoff evidence](../../researches/research-2026-12-04-adaptive-cli-presentation.md#foreground-reply-ownership)

**Built fallback.** At `c60c182b`, Doctor reported `Background unavailable` in text and JSON for automatic, explicit Light, and explicit Dark palettes. With stdout redirected, terminal stderr stayed empty, TTY settings were preserved, and the next reader received exactly `61 62 0a`. All 2,757 unit and 2,820 application cases passed. Review of `edf69ff7..c60c182b` found no issues.

**Passive probe.** Environment and color depth stayed constant across the three requested pane states for each Node.js version and stdout destination. The iTerm2 probe was recorded at `f9bf2634`. Review of the Ghostty and Rex results in `f9bf2634..eb660535` found no issues. [Terminal experiment results](../../researches/research-2026-12-04-adaptive-cli-presentation.md#terminal-experiment-results)

| Terminal on macOS | Independent evidence and limits |
| --- | --- |
| iTerm2 | The session API confirmed the pane background with credentials and returned HTTP 401 without them. The passive probe preserved queued keys in a controlled PTY. With appearance fixed at Light and the peer focused, the scheme query returned Light → Dark → Light. Its ordinary-shell handoff later failed. [Scheme readings](../../researches/research-2026-12-04-adaptive-cli-presentation.md#iterm2-color-scheme-reply) · [Shell handoff](#iterm2-ordinary-shell) |
| Ghostty | Peer focus and TTY settings were verified. The passive run lacked an independent color reading. |
| Rex | The session confirmed peer focus and both panes retained their TTY settings. Screen exports showed the stage markers and omitted background RGB. |

## Phase 2.2 evidence

The original background design was reviewed in `d7231428..6c51d436`. Supplied white → black → white luminance with `auto` and explicit Light passed in text and JSON (six cases). The iTerm2 trial exercised the appearance disagreement in a disposable pane. The multi-source design retains the supplied-luminance behavior.

The [collector result](../../researches/research-2026-12-04-adaptive-cli-presentation.md#collector-result) distinguishes a pane measurement from an app preference and a reading from the wrong display host. Traced Doctor’s supplied measurement and the runtime palette hint to their separate entry points.

The [resolution rules](../../researches/research-2026-12-04-adaptive-cli-presentation.md#resolve-and-render) preserve supplied measurements and palette overrides. Eight measurement tests and 13 Doctor routing tests passed. Built Node.js Doctor reported `Background unavailable` in text and JSON with the expected fallback and explicit palettes.

The [pane RGB qualification procedure](../../researches/research-2026-12-04-adaptive-cli-presentation.md#qualifying-a-pane-rgb-source) requires independent color and handoff checks. The controlled foreground replay on Node.js 26.13.1 reproduced lost interleaved keys, stale RGB and late reply bytes. Its unread-key control preserved bytes but reported different TTY settings. The replay supports rejecting the existing reader. A suitable ordinary-CLI transport remains open.

| Design checkpoint | Verified revision | Reviewed range and outcome |
| --- | --- | --- |
| Inspector standard | `dc933e4a` | `d7231428..dc933e4a` · No findings |
| Collector result | `d1c4896d` | `dc933e4a..d1c4896d` · Clarified supplied provenance after review. Re-review passed. |
| Resolution and reporting | `cfc2dfa0` | `d1c4896d..cfc2dfa0` · Preserved the color supplied with luminance after review. Re-review passed. |
| Qualification procedure | `6c51d436` | `cfc2dfa0..6c51d436` · Made transport discovery an open item for each terminal and aligned the supplied-color wording. Re-review passed. |

### Multi-source design verification

The report examples distinguish declared Light, optional black RGB, and an explicit Dark palette. Build and 21 focused Doctor cases verified the shipped compatibility baseline. The source map was checked against the documented protocol and settings scopes and the existing passive and active trials. Ordinary-CLI access remains unqualified.

| Checkpoint | Verified and reviewed range | Outcome |
| --- | --- | --- |
| Report meaning | `3834198f..4dee238c` | Clarified the RGB-only unknown report. Re-review passed. |
| Source map | `4dee238c..e3d874f4` | Five source families checked against their scopes and limitations. No findings. |
| TypeScript sketch | `e3d874f4..74d4e6c0` | Type-checked against the repository runtime and theme types. No findings. |
| Resolver decision table | `74d4e6c0..dda01fa2` | Added qualified app precedence and 16-bit rounding cases. Re-review passed. |
| Live acceptance procedure | `dda01fa2..44cea0f7` | Distinguished fixed session appearance from changing RGB. Design and test re-reviews passed. |

The TypeScript reader sketch type-checked against the existing runtime and palette types. Built Node.js Doctor returned the existing unavailable reason in text and JSON. A repeat of the controlled PTY replay on Node.js 26.13.1 reproduced lost keys and late replies with the old reader. Its unread-key control also changed TTY settings, so the replay supplies rejection evidence only.

A synthetic model matched the [resolver table](../../researches/research-2026-12-04-adaptive-cli-presentation.md#resolver-decision-table) across 14 design rows and 46 fixture/order comparisons. Production resolver and renderer verification belongs to the implementation checkpoint.

## Phase 2.3 evidence

**Apple Terminal.** Automatic styling uses the Dark fallback. Currently, theme detection is out of scope because reading the tab’s background through macOS Automation can trigger a permission prompt during routine commands such as `--version`.

The revised standard treats changes within one pane as an additional capability. Earlier Light → Dark → Light trials below document what those builds observed. Built Doctor uses `Palette` for the selected colors and `Ghostty config` for a theme read from saved settings.

The controlled PTY replay started from `b1dff818` on macOS 26.7.3. Eight cases per runtime on Node.js 22.23.5 and 26.13.1 reproduced the scheme reader’s key loss, stale attribution and late replies. The no-reader control preserved every key. In a separate ownership control, both callers received their intended replies when the current caller’s Dark reply arrived first. [Scheme handoff results](../../researches/research-2026-12-04-adaptive-cli-presentation.md#scheme-query-handoff)

The initial Ghostty and Rex live trials used Node.js 22.23.5 on macOS 26.7.3, the scheme reader at `c4da2431`, and built Doctor from `b1dff818`. Both stdout destinations were tested for the scheme query. Built fallback controls used piped stdout for text and JSON. [Live procedure](../../researches/research-2026-12-04-adaptive-cli-presentation.md#live-acceptance-procedure) · [Terminal checklist](../plan-2026-12-04-adaptive-cli-presentation.md#verify-fresh-panes-in-the-built-cli)

| Terminal and candidate | Ordinary CLI access | Independent reference and observed result | Shell handoff | Built Doctor |
| --- | --- | --- | --- | --- |
| iTerm2 · scheme query | Foreground reader in an ordinary shell | With appearance pinned to Light, the reply tracked the background. [Three readings](../../researches/research-2026-12-04-adaptive-cli-presentation.md#iterm2-color-scheme-reply) | Failed with terminal and redirected stdout. The successor received only `c\n`. | Disabled. Built fallback preserved `abc\n`. [Ordinary shell](#iterm2-ordinary-shell) |
| iTerm2 · scripting variables | `profileName` identifies the session profile. `effectiveTheme` describes the OS appearance in the global context. The documented `ReportVariable` reply uses terminal input. [Variable scopes](https://iterm2.com/3.7/documentation-variables.html) · [Reply transport](https://iterm2.com/documentation-escape-codes.html#report-variable) | No calling-session declaration from these variables | No production query | Open |
| Ghostty 1.4.0 · scheme query | Stderr request, stdin reply in the same surface | Black background, green → magenta → green foreground, white peer focused. Light → Dark → Light with both outputs. | Failed. Next reader got `c\n` instead of `abc\n` with either output. No-reader control preserved all keys. TTY settings matched. | `unknown`, `Background unavailable`. Both formats preserved the full line and TTY settings. |
| Ghostty 1.4.0 · surface ID and applied configuration | Child can identify its surface. No scheme getter found in the checked interfaces. | [Surface identity and reload check](#ghostty-surface-discovery) | No input-safe reader found | Known limitation in 1.4.0 |
| Rex app 1.0.0 · owning-client appearance | Server 1.0.1 (API 31) exposes block ownership and client inspection. No effective-appearance getter appeared in the server schemas or the attached app’s actions. | Client scheme actions change the setting. No ordinary-CLI readback established. | No reader to qualify | Open |
| Rex · block scheme query | Stderr request, stdin reply in the same block | Explicit block scheme, fixed black RGB, green → magenta → green foreground, white peer focused in the attached session. Light → Dark → Light with both outputs. | Failed. Next reader got `c\n` with either output. The control preserved `abc\n` and TTY settings matched. | `unknown`, `Background unavailable`. Both formats preserved the full line and TTY settings. |
| Rex · owned-block inspection | `REX_BLOCK` identifies the caller. The server reports its owner. | [Owned-block trial](#rex-owned-block-discovery) found identical readbacks for explicit and brightness-derived schemes. | No new theme reader to qualify | Open |
| Rex · terminal block data stream | Fresh Node.js child used the inherited server address and block ID. | [Initial theme message](#rex-block-data-stream) distinguished a block declaration from brightness fallback. | Passed for success, timeout and interruption | [Built reader checks](#built-rex-reader) |

| Section | Reviewed range | Outcome |
| --- | --- | --- |
| Scheme reader and PTY handoff | `b1dff818..475eec5a` | Review fixes separated the clean verdict from failure reproduction, anchored output to each trial, and added a passing two-caller control. Re-review passed. |
| Ghostty live trial | `475eec5a..27ada074` | Checked the fixed-black scheme readings, lost keys and built fallback against the receipts. No findings. |
| Rex discovery and live trial | `27ada074..3dbd4f20` | Checked the installed API and client scope, the unowned block’s scheme readings and the handoff receipts. No findings. |
| Ghostty fixed-configuration palette | `e4ca7d95..2ce5c78e` | Review corrected config directory ownership, bounded CLI exit during a stalled file read and clarified supported backgrounds. The final build passed the first-pane, save/reload and input checks. Code, test and docs re-review found no remaining issues. |
| iTerm2 variables | `6a9fb87a..78b0d557` | Review confirmed the scope and reply transport of the iTerm2 variables. |
| iTerm2 guide and fresh-profile evidence | `2a2e3369..c422efbd` | Review confirmed the profile and suite scope, both fresh cases and the documented limits after launch. |
| Fresh Rex Light evidence | `0f604fbd..fcb4e2d5` | Review confirmed the app-owned Light result and the separate controlled Dark evidence. |
| Fresh Ghostty evidence and guide | `c4908b79..0f604fbd` | Review confirmed the built output, both first-pane checks and the open status of the other terminals. |
| Ghostty home-relative configuration includes | `09e18a64..e89f4eaa` | Test review found two cases where Ghostty reports invalid repeated includes. Both have regression tests. The corrected build passed real first-pane, override and input checks. Code and test re-review passed. |
| iTerm2 ordinary-shell and built fallback checks | `cdfa0572..b00ddbfa` | Review clarified that the probe observed the inherited launch-profile value. Re-review passed. Live appearance remains open. |
| Ghostty surface discovery | `f527dc30..24c6ffac` | Verified the two surface IDs and the difference between saved and applied settings. No findings. |
| Rex owned-block discovery | `24c6ffac..53178567` | Verified the five CLI-owned block states and the separate GUI-owned block metadata check. No findings. |
| Rex block data stream | `f49d635e..c9b44010` | Checked initial declarations, brightness fallback, defaults and all 17 shell handoffs against the fixture receipts. No findings. |
| Rex.app-owned pane | `60578684..a136cf95` | Corrected the configured RGB readings across the three states. Re-review confirmed the scheme sequence, pane override and peer focus. |
| Rex reader integration | `a136cf95..2e0e454e` | Review added terminal identity checks and a repeatable control/data protocol test. Re-review passed. |
| Rex validation record | `2e0e454e..6dd2989a` | Review confirmed which checks passed in Rex.app and which passed in the separate two-block control. |
| Shared automatic palette | `4da734ec..546a4cec` | Review moved JSON stderr preparation to its command and covered hint precedence, queued navigation and interruption. Re-review passed. The real-PTY interruption check now lives in the [manual startup spike](../../../scripts/spikes/adaptive-color-research/startup.mjs). |
| Rex.app Light record | `546a4cec..7754942f` | Reviewed live Light styling, Doctor output, input handoff and the open Dark and return checks. |
| Manual startup spike | `7754942f..2b9e776b` | Reviewed the opt-in built CLI check for timeout, queued menu input and interruption. The regular routing tests use injected streams. |

The earlier build and all 21 focused Doctor measurement and routing tests passed. The [built Doctor checks](../plan-2026-12-04-adaptive-cli-presentation.md#verify-fresh-panes-in-the-built-cli) track integration separately from the research trials.

### Terminal appearance checks in the test suites

Four Doctor formatting cases passed with an empty environment apart from the executable search path. They cover Light, Dark, a measured background with an explicit palette, and the unavailable report. General CLI flag and version badge checks remain in the regular suites. The palette, Ghostty, iTerm2 and Rex replays passed as five directly invoked scripts. Real-pane styling and input handoff use the disposable-pane spikes. The suite audit found no remaining desktop-terminal launch or profile lookup in the terminal-theme tests. Codex CLI and Pandoc have separate integration suites with declared prerequisites. [Contributor testing guide](../../guides/testing.md#terminal-appearance-checks)

Review of the migration at `d58d5542..e1288117` found one missing format check. Invalid supplied luminance now produces the same unavailable text and JSON as a missing measurement. All four formatting cases passed with 20 assertions.

### Fresh Ghostty panes

On the runtime committed in `13340ac6`, Ghostty 1.4.0 and Node.js 22.23.5 passed four first-pane runs with the hint unset (fixed Light and Dark, each with default and explicit `auto`). An independent background reading confirmed each fixed theme, and the opposite-colored peer held focus. Doctor text and JSON on terminal and redirected stdout credited `Ghostty config`, with JSON origin `ghostty-configuration` and no measured RGB. An opposite launch hint changed the reported source. An opposite explicit flag changed only the palette.

The badge, command diagnostic and first menu used the expected colors. The next reader received exactly `abc\n` once. One queued Down selected Data, Return opened it and Escape restored the terminal settings. The separate startup spike passed the timeout, menu and interruption checks. Code and test review of `17053608..c4908b79` added coverage for a supplied Light palette over fixed Dark evidence. Re-review passed. [Manual spike](../../../scripts/spikes/adaptive-color-research/ghostty-fixed-palette.ts)

### Shared invocation palette

At `2889c8fc`, the built CLI used the calling block reader for automatic styling. Focused routing checks covered omitted and explicit `auto`, palette hints, explicit overrides, disabled color, redirected streams, parser diagnostics, the menu and both Doctor formats. Built PTY runs counted one local connection for both omitted and explicit `auto` version requests and zero for explicit Light, disabled color and help. An invalid global theme still produced the parser diagnostic before the badge. A silent local reader in a controlled PTY exercised the collection deadline on Node.js 22.23.5. The version badge rendered with the Dark fallback. The first menu received the queued Down once, Enter selected Data and Escape exited. An interrupt during collection exited 130 before rendering the badge.

In an ordinary Rex.app-owned shell on macOS, a separate query confirmed Light over black with the white peer focused. With Node.js 22.23.5 and the runtime from `2889c8fc`, Doctor text and JSON on terminal and redirected stdout all reported Light from `Rex block`. Each successor received exactly `abc\n` with matching terminal settings. The terminal export showed the Light badge, bold black error label and black menu highlight. A Down key queued before launch selected Data exactly once. Enter opened its submenu, and Escape restored the shell settings. The independent reference stayed Light. The built Dark and return-to-Light checks remain open for the app-owned shell.

### Rex shared styling control

In a separate Rex CLI-owned shell on macOS, the built CLI from `2889c8fc` followed a declared Light → Dark → Light sequence. The calling background stayed black and the peer held focus. Independent scheme replies were `2 → 1 → 2`.

| Built check | Result |
| --- | --- |
| Doctor text and JSON, terminal and redirected stdout | All 12 reports matched the declaration. |
| Version and command diagnostic | The captured badge changed from the Light fill and blue version to white and cyan on black, then back. The error label changed from bold black to bold bright white and back. |
| Interactive menu | The selected item used black, cyan, then black. At each state one Down queued before launch selected Data, Enter opened its submenu and Escape restored the terminal settings. |
| Noninteractive shell handoff | All 18 runs across Doctor, version and the diagnostic left exactly `abc\n` for the successor and preserved terminal settings. |

### Fresh Rex pane

On the runtime from `13340ac6`, an ordinary Rex.app-owned pane declared Light over black, confirmed by a separate reading with a white peer selected. On Node.js 22.23.5 both the default and explicit `auto` passed. Doctor text reported `Light (Rex block)` and `Palette  Light (auto)`. JSON kept origin `detected`. Both formats passed with terminal and redirected stdout. The badge, diagnostic and menu used the Light colors. All 12 noninteractive runs left exactly `abc\n` for the next reader. In both menus, one queued Down selected Data, Return opened it and Escape restored the terminal settings.

At `14ae59e9`, a new app-owned split on Auto again declared Light over black with the white peer focused. Both flag modes passed all 14 built checks. Each noninteractive successor received exactly `abc\n`, and both menus preserved the queued selection and terminal settings. The [CLI-owned shell](#rex-shared-styling-control) supplied the Dark coverage.

### Ghostty surface discovery

At `f527dc30` on macOS 26.7.3, fresh Node.js 22.23.5 children inherited distinct `GHOSTTY_SURFACE_ID` values in two disposable panes. Each ID stayed stable through both reloads. With the white peer focused and the calling background fixed at black, the calling foreground stayed green after the config file changed to Dark. It turned magenta on reload and green again on reloading Light. Reading the file during the interval would have reported Dark too early. [Surface ID in Ghostty 1.4.0](https://github.com/ghostty-org/ghostty/blob/v1.4.0/src/Surface.zig)

At `3e971f59`, a fresh Node.js 22.23.5 child in Ghostty 1.4.0 read its environment without accessing terminal input. It inherited a valid `GHOSTTY_SURFACE_ID`. The inspected environment contained no Ghostty scheme or IPC endpoint variable and no `COLORFGBG`.

The installed Get Terminal Details intent exposes title, working directory, PID, TTY and kind. The scripting dictionary also exposes surface identity. Tagged IPC accepts a surface ID to target a new tab, with no action to read that surface’s applied scheme. The embedding API’s scheme setter requires an in-process surface handle. `+show-config` loads configuration in the helper process. These interfaces supplied no getter for an ordinary child. This closes the live-reader investigation for the tested interfaces. [IPC actions](https://github.com/ghostty-org/ghostty/blob/v1.4.0/src/apprt/ipc.zig#L67-L74) · [Embedding API](https://github.com/ghostty-org/ghostty/blob/v1.4.0/include/ghostty.h#L1128-L1136) · [Configuration helper](https://github.com/ghostty-org/ghostty/blob/v1.4.0/src/cli/show_config.zig) · [Scripting dictionary](https://github.com/ghostty-org/ghostty/blob/v1.4.0/macos/Ghostty.sdef)

### Ghostty fixed configuration

On macOS with Ghostty 1.4.0 and Node.js 26.13.1, two disposable first panes ran the same fresh Node.js probe with the hint unset. Each child followed its own process ancestry to Ghostty. The Light instance had no launch options. The Dark instance exposed both the switch disabling default files and the absolute path to its custom config, which included the Dark settings. The probe used no terminal input. This checks configuration ownership. Built palette and handoff results are separate. [Discovery spike](../../../scripts/spikes/adaptive-color-research/ghostty-configuration.ts)

On the build based on `c59d14d6`, the named Light theme selected Light and the custom instance’s included background override selected Dark. On the Light configuration, an inherited Dark hint selected Dark and an explicit Light flag won over the hint. File fixtures checked theme lookup, root and nested include order, ambiguous pairs, missing themes and cycles.

The table records the final packaged build at `2ce5c78e` on Node.js 22.23.5. The first-pane and shell checks also passed on Node.js 26.13.1 during development. The Linux path has file-fixture coverage. Live launches here used macOS.

| Ghostty 1.4.0 on macOS | Built Doctor and styling | Shell handoff |
| --- | --- | --- |
| First pane, fixed Light and fixed Dark | With the hint unset, omitted and explicit `auto` used the expected palette for the badge, diagnostic and first menu. Doctor text and JSON kept the live theme unknown and credited the palette to Ghostty configuration. | Each successor read exactly `abc\n`. One queued Down opened Data on Return. Escape restored the original terminal settings. |
| Save, then reload in the same Light pane | Saving the Dark override selected Dark while a separate fixture query still measured the original light RGB. After reload the measured background was black and Doctor still selected Dark. | Both runs preserved the queued line and terminal settings. |
| Conflicting shell directories | With a separate default Light instance open, the custom Dark instance kept its own palette. Pointing the child’s configuration directories elsewhere left both instances on their own palettes. Doctor also returned the same palette with piped stdin and terminal stderr. | The config lookup used no terminal input. |

A packaged Node.js process also exited with the Dark fallback when its lookup child blocked opening a FIFO. Both ESM and CommonJS package entry points read Light and Dark in the corresponding Ghostty instances. The managed suites passed all 2,769 unit and 2,824 app cases.

Run the [in-pane acceptance spike](../../../scripts/spikes/adaptive-color-research/ghostty-fixed-palette.ts) after building the CLI. Pass the expected `light` or `dark`, then repeat with `--color-theme=auto`. The spike checks the built commands and prompts for the handoff keys.

At `e89f4eaa`, the built CLI followed a home-relative include that pointed back to a previously loaded Ghostty default file. Fresh Light and Dark panes with no hint both credited `Ghostty configuration` in Doctor text and JSON. Ghostty’s effective background confirmed both classifications. An opposite hint selected `Ghostty launch hint` and an explicit flag overrode it. In the Light include fixture, omitted and explicit `auto` preserved the queued line and menu selection, including restoration of shell settings on Escape. The save and reload checks also preserved the queued line.

Ghostty 1.4.0 accepted a single include of a default file. Its configuration validator rejected a missing optional include repeated as required and a cycle across multiple files, even when its configuration display still printed a background. The reader leaves the palette at fallback for these invalid configurations when no stronger source is available. The corrected build passed 2,770 managed unit cases and 23 focused Doctor and palette-routing application cases.

### Ghostty launch hint

On Ghostty 1.4.0 for macOS, two disposable theme files set the same environment variable to `light` or `dark`. Both used a black background. A separate foreground query confirmed green for the applied Light file and magenta for Dark before any test keys were queued. Each reading below came from a fresh Node.js 22.23.5 child. The original shell retained its surface ID across reload and the new split had a distinct ID. [Opt-in spike](../../../scripts/spikes/adaptive-color-research/ghostty-launch-hint.ts)

| Theme selection and applied switch | Original shell at launch | Same shell after reload | New split opened after reload |
| --- | --- | --- | --- |
| Paired files, Dark → Light | `light` | `light` | `light` |
| Paired files, Light → Dark | `light` | `light` | `dark` |
| Directly selected file, Dark → Light | `dark` | `dark` | `light` |

A fourth run repeated the first-pane mismatch. With Dark still applied, a new split inherited `dark` while the original shell had inherited `light`. After reload to Light, each shell kept its own launch value. In all 13 readings, the successor received exactly `abc\n` from `ab` queued before the environment read and `c\n` sent after exit. Terminal settings matched before and after. The marker preserved shell input but failed as evidence of the calling pane’s applied scheme, including at first launch with paired files.

**Built palette fallback.** On the working tree based on `39612a2e`, built Doctor on Node.js 22.23.5 reported `Dark (Ghostty launch hint)` in a directly selected Dark pane, kept Dark in that shell after reload to Light, and reported Light in a new split. Both reports used redirected stdout. In all three cases they agreed on the palette, reported an unknown terminal theme, and preserved `abc\n` and TTY settings. [CLI color guide](../../guides/cli-output-and-color.md#ghostty-launch-hint)

In a controlled PTY the built version badge and parser diagnostic matched the corresponding explicit palette for each hint. Explicit overrides won and `NO_COLOR` suppressed ANSI. The first menu used the expected accent for each hint and Escape exited successfully.

**Baseline without the hint.** At `380d5b9a`, built Doctor with a simulated Ghostty environment and the hint unset returned `theme: "unknown"` and a Dark palette with origin `fallback`. Subsequent [fixed-configuration checks](#ghostty-fixed-configuration) cover fresh launches without the hint. [Fixed-configuration checklist](../plan-2026-12-04-adaptive-cli-presentation.md#choose-the-auto-palette-from-a-fixed-ghostty-configuration-without-user-setup)

### Rex owned-block discovery

At `24c6ffac` on macOS 26.7.3, Node.js 22.23.5 read `REX_BLOCK` in two disposable blocks. Each value matched its server block ID. A dedicated Rex CLI client claimed the calling block on server 1.0.1 (API 31). Ownership stayed fixed and the session reported the peer focused. With foreground and screen content held constant, the owner changed only the block’s theme settings.

| Block setting | Background confirmed by `OSC 11` | Scheme query reference |
| --- | --- | --- |
| Explicit Light → Dark → Light | Black throughout | Light → Dark → Light |
| Scheme omitted | Black → white | Dark → Light |

The block and owner records, `modes`, HTML export, and VT export with palette and modes were identical across all five states. A separate Rex.app 1.0.0-owned terminal also advertised ownership, `set_theme`, and no scheme getter or change event. The installed `rex block stream` command reported that it was unimplemented. The foreground query supplied the fixture reference only. [Rex server API](https://www.superlogical.com/rex/docs/reference/api) · [Terminal block methods](https://www.superlogical.com/rex/docs/reference/lua)

### Rex block data stream

At `f49d635e`, a fresh Node.js 22.23.5 process in a disposable Rex shell block read its inherited `REX_SERVER` and `REX_BLOCK` on macOS. On Rex server 1.0.1 (API 31), the TypeScript spike resolved that exact block with `target.resolve`, attached to its session and opened `rex.data.terminal.v1` with a `data.connect` ticket. The server’s `/llms.txt` documents the initial resize and theme messages. The reader matched the channel nonce from the data handshake and read the block’s theme before any subsequent theme change. [Rex server API](https://www.superlogical.com/rex/docs/automate/server-api)

| Calling block setting | Initial stream result with terminal and piped stdout |
| --- | --- |
| Declare Light → Dark → Light with black RGB | `light` → `dark` → `light` |
| Keep Light and change black to white, then test Light with RGB omitted separately | `light` with white RGB and `light` with no background field |
| Omit the scheme with black, then white RGB | Both theme messages omitted `scheme`. The separate terminal query returned Dark, then Light. |
| Restore all built-in defaults | No initial theme message arrived within 1.3 seconds on either output. |

A fixture client owned the calling block and set its state. The Rex session kept the peer focused, with the opposite scheme through the Light → Dark → Light sequence. Independent terminal queries checked each declaration and each supplied background before keys were queued. For each of the eight settings, two fresh readers ran, one per stdout destination. A seventeenth reader received `SIGINT` after the initial resize while waiting for the default theme. In all 17 runs, the successor received exactly `abc\n` from `ab` queued before collection and `c\n` sent after exit. Terminal settings matched before and after. The stream reader used no terminal input or mode changes.

An explicit `theme.scheme` establishes the declaration applied to the block. An omitted scheme alongside RGB identifies Rex’s brightness fallback. The theme message has no field identifying the client, profile or desktop setting that supplied a declaration.

### Rex.app-owned shell pane

At `60578684`, an ordinary shell in a new split ran the TypeScript reader. Rex.app owned the block, and the existing peer kept focus. After a white-background Light baseline, the reader returned Light → Dark → Light with terminal and piped stdout as the app appearance changed. During the sequence a pane-local override held the background black. Separate terminal queries confirmed black at each step, scheme replies of `2 → 1 → 2`, and a foreground change from dark to pale and back. Ownership, focus and TTY settings matched across the reads.

With the pane-local override active, `OSC 11` reported black throughout. The stream’s `theme.background` followed the configured palette through light, dark and light defaults. A Doctor reader can use the block’s declaration independently of RGB and needs a separate qualified measurement to report the pane’s live background.

### Built Rex reader

At `2e0e454e`, standalone Doctor read the confirmed block’s declaration through the local Rex stream. Both report formats credited `Rex block`, with a null reason, a detected palette and no measured RGB. An ordinary GUI-owned pane passed the Light checks with the peer focused. A valid ID for a different live block and a detached process both returned `unknown`.

| Trial | Built Doctor result | Shell handoff |
| --- | --- | --- |
| Rex.app-owned shell, Light over black | Text and JSON agreed with terminal and piped stdout. | All four successors received exactly `abc\n` with matching terminal settings. |
| Separate two-block control, black background with an explicit declaration | Light → Dark → Light with the opposite-scheme peer focused. Both formats and stdout destinations passed at each step. | Passed all 12 successes. |
| Silent local endpoint in the GUI-owned shell | Deadline produced the unavailable report. `SIGINT` cancelled with exit 130. | Both preserved the four input bytes and terminal settings. |

The built run in Rex.app timed out waiting for the Dark test state. Dark and return-to-Light remain open for that pane. The build, source and Doctor type checks, 2,764 unit tests and 2,821 application tests passed.

### Foot exploratory check

At `c690bfe9`, built Doctor reported `unknown` and `Background unavailable` in Foot 1.28.0. Text and JSON each matched their piped output. All four invocations and the no-reader control preserved the queued line `abc\n` and the original terminal settings.

The [scheme probe](../../../scripts/spikes/adaptive-color-research/scheme-reader.ts) returned Light → Dark → Light with terminal and piped stdout while the peer window held focus. The calling background stayed black and its foreground changed green → magenta → green. In all six reads, the probe consumed the queued `ab`. The successor received only `c\n` despite matching terminal settings. This reader failed the shell-handoff check.

#### Foot window inspection without terminal input

At `9929e29a`, fresh Node.js processes inspected both windows with terminal and piped stdout. In each mode, the caller switched Light → Dark → Light while the peer used the opposite scheme and held focus during the reads. Rendered foreground colors independently confirmed each switch over black. The inherited `TERM` and `COLORTERM` values and the desktop appearance preference stayed constant across the switches.

| Foot 1.28.0 mode | What the child could identify | Live scheme availability |
| --- | --- | --- |
| Standalone | Each shell had a distinct TTY and Foot process. Process ancestry matched one compositor window. | The window metadata exposed no scheme field. Standalone Foot does not start the Foot server listener. |
| Server | The shells had distinct TTYs, but their shared Foot process matched both compositor windows. | Twelve fresh connections to the known server socket received no bytes within 250 ms. The protocol opens windows and forwards theme-switch signals for an existing client. It defines no request to read a window’s current scheme. [Client protocol](https://sources.debian.org/src/foot/1.28.0-1/client-protocol.h/) · [Server implementation](https://sources.debian.org/src/foot/1.28.0-1/server.c/) |

All 12 shell handoffs per mode preserved `abc\n` and the original terminal settings. None of the checked interfaces supplied the calling window’s live scheme without a terminal-input reply.

### Fresh iTerm2 profiles

In iTerm2 3.7.9, a fresh Node.js child matched its inherited `ITERM_PROFILE` to a saved fixed Dark profile. Two independent settings suites then supplied identically named profiles with opposite sRGB backgrounds. In both fresh shells, `IT2_SUITE` matched the owning instance and an independent pane measurement confirmed the classification. The Dark caller also exercised a nondefault profile with a Light default. `COLORFGBG` can contain configurable ANSI indices, so the reader uses the saved profile. A profile or preset change in the same shell can make this launch evidence stale. [iTerm2 launch variables](https://github.com/gnachman/iTerm2/blob/v3.7.9/sources/PTYSession/PTYSession.m#L3581-L3599) · [Color index calculation](https://github.com/gnachman/iTerm2/blob/v3.7.9/sources/PTYSession/PTYSession.m#L6029-L6064)

On the runtime in `2a2e3369`, four fresh-pane cases passed on Node.js 22.23.5 (Light and Dark, each with default and explicit `auto`). Both callers used a nondefault profile with the same name across suites. Their defaults had opposite colors. With the peer focused, both Doctor formats on terminal and redirected stdout credited `iTerm2 profile`, with JSON palette origin `iterm2-profile`. An explicit opposite palette changed only the palette. The version badge, diagnostic and menu matched the automatic colors. Each successor received exactly `abc\n`, one queued Down selected Data, Return opened it and Escape restored shell settings. [Fresh-pane spike](../../../scripts/spikes/adaptive-color-research/fresh-pane.ts)

Review of `fcb4e2d5..2a2e3369` added checks for profile lookup eligibility, command failures, timeout and interruption. The helpers close their input pipes and are cancelled together. Re-review passed. The managed suites passed 2,774 unit tests and 2,825 application tests. The source describes the saved launch profile. Same-pane switching has no live-reader claim.

### iTerm2 ordinary shell

At `09e18a64`, Node.js 22.23.5 ran the foreground scheme reader in an ordinary iTerm2 3.7.9 shell. With `ab` queued before launch and `c\n` sent after exit, the successor received only `c\n` with both terminal and redirected stdout. The no-reader control and built Doctor text and JSON preserved `abc\n`. Terminal settings matched in all five cases. [Research reader](../../../scripts/spikes/adaptive-color-research/scheme-reader.ts)

In the same pane, the fixture applied Solarized Light → Solarized Dark → Solarized Light with the background held black and the white peer selected. The foreground color changed and returned to its initial value. Fresh Node.js children inherited the same `ITERM_PROFILE`, `ITERM_SESSION_ID` and `COLORFGBG` values throughout. The documented current-profile query uses the terminal input queue. The session API exposes session-local profile properties and requires authorization. [Profile utility](https://iterm2.com/documentation-utilities.html#it2profile) · [Session properties](https://github.com/gnachman/iTerm2/blob/v3.7.9/proto/api.proto#L1221-L1246) · [API access](https://iterm2.com/python-api-auth.html)

Across the three presets, all 12 built Doctor reports (text and JSON on terminal and redirected stdout) showed `Unknown` and `Dark (fallback)`. The badge kept its black background and the diagnostic stayed bold. In each state one queued Down selected Data, Return opened its submenu, and Escape restored the terminal settings. Live appearance detection and styling remain open.

## Terminal theme reader layout

Command startup and Doctor now use the shared collector. The four source replays and four Doctor formatting cases passed before and after the move from `433aeff3`. Both module formats built with the relocated Ghostty helper.

Review of `433aeff3..03bb4314` confirmed reader order, the synchronous Ghostty hint and lazy Rex transport loading. The standalone package spike saw both ESM and CommonJS launch the shipped helper. Fixture runs checked eligibility, palette precedence and timeout cleanup. The Rex protocol replay and PTY startup checks passed for cancellation, channel cleanup and queued menu input. Terminal-specific replays run from `scripts/spikes/`. [Spike commands](../../guides/testing.md#terminal-appearance-checks)

Review of `03bb4314..cc90470d` confirmed the package spike distinguishes the shipped helper from its fixtures and the standalone Rex replay retains its protocol and cleanup checks.

On Node.js 22.23.5 the built CLI passed in fresh Light and Dark panes in Ghostty and iTerm2 and a Light pane in Rex.app. With the flag omitted and with explicit `auto`, Doctor text and JSON, palette-sensitive styling, queued menu selection and shell handoff passed. [Earlier Rex Dark control](#rex-shared-styling-control)

The tracked fresh-pane spike now supports Rex. Review of `cc90470d..4ebb1f35` confirmed the expected source, palette and shell handoff in the spike and its guide. All three implementation and verification ranges closed without remaining findings. The managed suites passed 2,747 unit and 2,815 application cases.

## Phase 3 evidence

Controlled time and captured output verified the 250 ms first frame, 100 ms cadence, the latest label at the original deadline, resize and cleanup, a fresh delay after a prompt, and silent redirected sessions. A synthetic caller running the bundled indicator on Node.js 22.23.5 under a PTY verified resize, clearing before the interruption message, exit 130, and no later writes. A pending delay let Node exit without drawing. The piped run preserved the caller's plain log bytes. [Focused tests](../../../test/cli-foundations/tui/waiting-indicator.unit.test.ts)

The scoped type check passed for source, tests, and scripts. The whole-tree check reported errors in unrelated playground fixtures. Formatting passed for the changed files. The whole-tree formatter still flags `scripts/spikes/adaptive-color-research/iterm-profile-replay.ts`.

## Phase 4 evidence

Controlled time verified that preparation can finish without scheduling a wait and that request rejection clears a visible frame before returning control. Synthetic workflows covered grouped Rename review and manual fallback, SQL review and recovery, mapping and shape review, and Stack fallback. The Stack capture showed that the frame cleared before the failure diagnostic reached stderr. Redirected SQL drafting stayed quiet until the result, and the other presenters kept their plain progress lines. [Presenter tests](../../../test/cli-foundations/interactive/analyzer-status.unit.test.ts) · [Stack tests](../../../test/data-stack/interactive/codex-review.app.test.ts)

On Node.js 22.23.5, the shared header-mapping workflow cleared preparation before the synthetic runner. The fast reply rendered the mapping without a frame. The delayed reply drew Braille and cleared it before the summary. The piped run preserved the plain progress and mapping summary. All three wrote the expected artifact. [Header mapping tests](../../../test/data-query/actions/header-modes.app.test.ts)

Focused `bun test` runs passed 12 unit and 70 application cases. The managed `bun run test:unit` and `bun run test:integration:app` suites passed on Bun 1.4.5. Build, lint, scoped types, and changed-file formatting passed. Whole-tree checks reported the same unrelated playground type errors and iTerm2 replay formatting issue recorded in Phase 3.

## Phase 5 evidence

Synthetic Project requests used the real presenters and preparation. Profile resolved at 200 ms. Template entered the same session and supplied the first frame at 250 ms. Interactive header revision and consent stayed quiet past the delay. The replacement helper had no frame at 249 ms and drew at 250 ms. A third review reused the revised candidate without another request or wait. Direct deterministic and fallback results and the two plain redirected stage lines passed. [Project lifecycle tests](../../../test/markdown-pdf/interactive/codex-authoring/page-information-lifecycle.app.test.ts)

Node.js 22.23.5 PTY captures showed a cursor-free fast Rename fallback and one Project completion line after clearing the Template frame, before the summary. The piped Project case preserved the two exact plain stage lines on stderr and the summary on stdout. Focused Bun tests covered Profile and Template outcomes and Rename rejection cleanup. [Rename tests](../../../test/rename/actions/file-codex-images.app.test.ts) · [Profile tests](../../../test/markdown-pdf/actions/profile-codex/progress.app.test.ts) · [Template tests](../../../test/markdown-pdf/actions/template-codex/integration.app.test.ts)

Focused `bun test` runs passed 11 unit and 116 application cases. Managed `bun run test:unit` and `bun run test:integration:app` passed on Bun 1.4.5. Build, lint, scoped types, and changed-file formatting passed. Whole-tree checks reported the playground type errors and iTerm2 replay formatting issue recorded in Phase 3.

## Phase 6 evidence

| Checkpoint | Reviewed range | Focused verification |
| ---------- | -------------- | -------------------- |
| Benchmark | `b0c3dca8..fea53ca5` | 3 unit and 24 application cases. Count and elapsed time appear immediately, including the compact narrow row. Synthetic empty and unrelated text leave the animation active. Matching text switches to `Streaming`, and clear precedes JSON. After review, the fixture's bounded release wait was extended past the test's observation window. [Benchmark capture](../../../test/codex-benchmark/benchmark-presentation.app.test.ts) |
| Font wait | `fea53ca5..0e785318` | 26 unit cases and the narrow keyboard application case. Deferred-choice coverage added after review verified a quiet prompt and the original hard deadline through continued waiting. Fast, redirected, search, custom-input, and cancellation handoffs passed. [Font tests](../../../test/markdown-pdf/interactive/font-suggestion-service.unit.test.ts) |
| Video frames | `0e785318..11e995bc` | 4 unit and 18 application cases. Braille cadence, counts, estimates, elapsed time, controls, pause and resume, and exact plain logs passed. Escape and Ctrl+C retain input ownership through settlement and release it before the next prompt. [Video presenter tests](../../../test/video/frames/progress.unit.test.ts) · [Video operation tests](../../../test/video/interactive/frames-operation.app.test.ts) |

Code and test review closed all three ranges without remaining findings. A built Node.js 22.23.5 PTY run held a synthetic benchmark turn, observed two waiting glyphs, released matching text, and confirmed the clear before the first JSON write. The managed `bun run test:unit` and `bun run test:integration:app` suites passed on Bun 1.4.5. Build, lint, scoped types, and changed-file formatting passed. Whole-tree checks reported the playground type errors and iTerm2 replay formatting issue recorded in Phase 3.

## Phase 7 evidence

The contributor guide was checked against the indicator and both presenters. Focused `bun test` runs passed 11 unit and 25 application cases on Bun 1.4.5. The tests exercised Project's single first-frame deadline and fresh delay after revision, plus the `video frames` cadence, pause, cancellation, and cleanup before the next prompt. [TUI guide](../../guides/cli-tui-architecture.md#reusing-the-waiting-indicator) · [Indicator tests](../../../test/cli-foundations/tui/waiting-indicator.unit.test.ts) · [Project tests](../../../test/markdown-pdf/interactive/codex-authoring/page-information-lifecycle.app.test.ts) · [Frame presenter tests](../../../test/video/frames/progress.unit.test.ts) · [Frame operation tests](../../../test/video/interactive/frames-operation.app.test.ts)

### Command guide verification

`bun run build` passed. On Node.js 22.23.5, 14 built help routes checked documented flags. Controlled pipes and a PTY verified Doctor text and JSON, the Dark automatic fallback, a synthetic Light launch hint with an explicit Dark palette, and the version badge with and without styling. Terminal compatibility descriptions use the earlier terminal-specific evidence. [Phase 2.3 evidence](#phase-23-evidence)

A synthetic built Data Query run showed the unstyled drafting indicator, skipped it on a fast reply, and cleared it before the result. Piped `--print-sql` emitted only SQL. Focused `bun test` runs passed 205 cases across 26 files, covering SQL review, header and shape review, Stack recovery, Rename, Markdown PDF helpers and font discovery, benchmark first-text handoff, and video progress and cancellation. [SQL tests](../../../test/data-query/interactive/codex-single-source.app.test.ts) · [Benchmark capture](../../../test/codex-benchmark/benchmark-presentation.app.test.ts) · [Earlier presenter evidence](#phase-4-evidence)

Local links, heading anchors, and lifecycle metadata passed for the changed documents. `git diff --check` and Markdown formatting of the edits passed. Existing table formatting differences remain in several documents.

### Documentation closeout

| Section                            | Reviewed content range | Review outcome                                                                                                                                                 |
| ---------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TUI architecture                   | `13468a1e..4496ae19`   | Clarified that Project's Template label appears on the first frame only while the session is active at the original deadline.                                  |
| Command guides                     | `4496ae19..18f04d23`   | Qualified the Profile and Template waits for fast requests. The documentation and test-evidence re-reviews passed. [Verification](#command-guide-verification) |
| Research and historical references | `18f04d23..83ce2359`   | Distinguished the shipped readers from the earlier design. Review clarified benchmark TTY and narrow-row behavior and preserved both original section anchors. |

Re-review passed for all three content ranges. The final section reran 60 focused Bun cases and checked built Doctor in Node.js 22.23.5 pipes for fallback, a synthetic Ghostty launch hint, and palette override. Relative paths, links, inbound anchors, the Mermaid flow structure, and lifecycle metadata passed. Both guide history paths resolved. [Completed plan](../plan-2026-12-04-adaptive-cli-presentation.md#phase-7-docs-validation) · [Research verification record](../../researches/research-2026-12-04-adaptive-cli-presentation.md#verification-record)

## Follow-up notes

- **Palette lookup** (`7cbbddc9..bb438873`). A plain CSV conversion on color-capable streams previously called the reader once and now calls it zero times. A Light version badge and a conditional warning on terminal stderr each called it once. Redirected Doctor JSON still reported Light with an explicit Dark palette. The CLI routing tests use an in-memory reader and captured streams. [Routing checks](../../../test/cli-foundations/color/palette-routing.app.test.ts)
- **iTerm2 replay** (`bb438873..4de3b90c`). Only the import layout changed. The sample-profile selection and cancellation replay passed, and the repository formatting check passed for all 1,576 files. [Replay script](../../../scripts/spikes/adaptive-color-research/iterm-profile-replay.ts)
- **PDF completion** (`4de3b90c..26947a35`). Re-review found that interrupting a warning’s palette lookup after the PDF was saved could hide the success message. The CLI now prints the warnings and saved path. A synthetic render confirmed that cancellation before publication still exits 130 and leaves the destination absent. [Rendering check](../../../test/markdown-pdf/actions/rendering/diagnostics.app.test.ts)

Re-review of `757ad7f6..26947a35` against canary passed with 98 focused tests and no remaining findings. The managed unit and application suites passed all 2,762 and 2,829 cases respectively. A built Node.js 22 run observed zero theme-worker launches for the CSV conversion and one for the automatic version badge.

### Single-row waiting indicator redraw

Single-row waits now redraw in one write per tick. Visual checks showed no flicker in Ghostty or iTerm2. [Captured frames](../../../test/cli-foundations/tui/waiting-indicator.unit.test.ts)

### Ghostty lookup packaging

The Ghostty reader starts a private worker directly. After a clean build, Doctor reported Light and Dark from `Ghostty config` in the fixture. The ESM and CommonJS checks and stalled-worker cleanup also passed. [Built CLI check](../../../scripts/spikes/adaptive-color-research/ghostty-packaged-palette.ts)
