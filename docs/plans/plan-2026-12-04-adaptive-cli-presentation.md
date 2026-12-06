---
title: "Adaptive CLI color and Codex waiting indicators"
created-date: 2026-12-04
modified-date: 2026-12-06
status: active
agent: codex
---

## Outcome and scope

Use one palette policy for standard commands and the interactive menu. Add focused terminal-theme inspection and readable Light and Dark version badges. Adopt a delayed Braille waiting indicator through the existing Codex presenters, then reuse it in selected progress displays.

Keep `picocolors` and the Node.js 22.23.5 runtime baseline. In `auto`, prefer the calling session’s detected scheme for all theme-aware styling. Doctor reports the observed theme and the origin of the invocation palette. Preserve per-stream styling eligibility, canonical plain text, output destinations, exit behavior, and machine-readable payloads. [Established CLI diagnostic color contract](plan-2026-08-21-cli-diagnostic-color-contract.md)

## Related Research

- [Adaptive CLI Color and Codex Waiting Indicators](../researches/research-2026-12-04-adaptive-cli-presentation.md)
- [Terminal theme readers and file layout](../researches/research-2026-12-06-terminal-theme-readers.md)

## Unified job record

[Implementation record](jobs/2026-12-04-adaptive-cli-presentation.md)

Use the same job record from the start of Phase 1 through Docs Validation.

Keep the record concise. Use one row per phase for changed files, implementation decisions, tests or smoke checks and their outcomes, and review findings or limits. Link to supporting evidence when a row needs more detail. Use repository-relative paths and omit machine-local details.

| Phase | Changes and decisions | Checkpoints | Verification | Reviewed range and outcome |
| ----- | --------------------- | ----------- | ------------ | -------------------------- |

Use `git rev-parse --short=8 <commit>` for commit references. For each phase checkpoint, record the tested revision and reviewed `base..tip`. After a review fix, rerun the affected checks and review the updated range before closing the phase. Use focused Bun suites during development and the built CLI under Node.js for entry-point and terminal smoke checks. Record synthetic and live observations separately.

## Phase 1. Shared palette and version badge

These checks established the palette and entry-point behavior before live detection was available.

- [x] Register global `--color-theme=auto|light|dark`. Resolve it once per invocation, before rendering. Explicit choices win. `auto` uses available background evidence or falls back to Dark. The menu opens immediately using the shared palette and its existing input flow.
- [x] Apply the research’s palette roles to shared diagnostics. Use the terminal foreground for labels on unmeasured backgrounds in `auto`. Give `--version` its specified foreground and background pairs and apply the global choice on the version fast path without a lookup.
- [x] Test the resolver once, including omitted and explicit `auto`, detected Light and Dark, missing evidence, overrides, and invalid values. Run one parity check with the same supplied Light evidence in `auto` for a standard subcommand and an interactive launch. Both select Light, and the menu sends no background query.
- [x] Check stdout and stderr independently with piped input, redirection, `--no-color`, and empty `NO_COLOR`. Check canonical diagnostic text after stripping styling. Verify both badge color pairs in a PTY running the built CLI.
- [x] Visually verify the Light badge and Dark fallback badge, including the name and version, on a light terminal.

## Phase 2. Doctor inspection and report styling

- [x] Add `doctor --terminal-theme` with matching text and `--json` evidence. Return the report and exit before dependency discovery. Combining the option with `--details` gives a usage error before either report runs.
- [x] Report the theme and source when given a measurement, alongside the invocation’s palette and origin. With no usable evidence, report `Not reported` in text and `unknown` in JSON, with a reason. An explicit palette still wins and `auto` falls back to Dark.
- [x] Apply the research’s compact and detailed Doctor roles to headings, values, states, and actions. Keep JSON plain and reserve stdout for the requested report.
- [x] Check the luminance cutoff and neighboring grays with supplied evidence. Verify fallback output, flag conflicts, plain JSON, and styling on a captured TTY.
- [x] Check Light Doctor report legibility in Rex with bold-as-bright emulated in the compact and detailed reports.
- [x] Assert that successful theme inspection makes zero dependency-inspector calls in the [Doctor routing tests](../../test/doctor/commands/routing.app.test.ts).

## Phase 2.1. Verify fallback behavior and record early probes

- [x] Measure Light → Dark → Light in the same Ghostty and Rex panes with a disposable `OSC 11` background request followed by a primary device attributes request (`DA1`). Controlled PTY replay reproduced lost keys, stale measurements, and late replies at the next reader. [Prototype results](../researches/research-2026-12-04-adaptive-cli-presentation.md#terminal-experiment-results)
- [x] When no background source is available, show `Background unavailable` in the text report’s Detection row and the JSON `reason` field. Keep palette override instructions in the CLI color guide and verify both output formats.

The passive probes and the iTerm2 scheme trial are recorded with their limits in the [job record](jobs/2026-12-04-adaptive-cli-presentation.md#phase-21-evidence).

## Phase 2.2. Define the inspector standard and design the collector

Design for an ordinary TypeScript CLI on Node.js across macOS, Linux, and Windows, without AppleScript, terminal-specific tools, or a custom launcher. Built Doctor accepts supplied luminance. The live design must also support Light or Dark from qualified evidence when RGB is absent.

**Completed background investigation**

- [x] Specified and checked the interpretation of supplied pane luminance, including a black background with an explicit Light palette.
- [x] Distinguished a caller-supplied measurement from a live observation with a source, value, and scope.
- [x] Traced supplied measurements through theme resolution, text and JSON reporting, and palette selection.
- [x] Wrote the independent-reference and shell-handoff procedure for a pane RGB source. [Reviewed design and evidence](jobs/2026-12-04-adaptive-cli-presentation.md#phase-22-evidence)

### Multi-source collector design

- [x] **Define the reported theme.** Use the effective session appearance. A qualified Light scheme remains Light with missing or black RGB. [Report examples](../researches/research-2026-12-04-adaptive-cli-presentation.md#signals-for-light-or-dark)
- [x] **Map sources to the session.** Documented access, freshness, inheritance, scope, and shared origins for five source families. [Source map](../researches/research-2026-12-04-adaptive-cli-presentation.md#signals-for-light-or-dark)
- [x] **Sketch collection in TypeScript.** Defined reader outcomes, supplied-input routing, deadline and cleanup ownership, and independent report rendering. [TypeScript sketch](../researches/research-2026-12-04-adaptive-cli-presentation.md#collector-result)
- [x] **Write the resolver decision table.** Specified precedence, provenance, disagreement, timeouts, and missing evidence. Each row defines the report fields and both palette choices. [Resolver decision table](../researches/research-2026-12-04-adaptive-cli-presentation.md#resolver-decision-table)
- [x] **Define the live acceptance cases.** Specified per-source references, independent appearance and RGB changes, and shell-handoff pass criteria for the original iTerm2, Ghostty, and Rex cases. [Live procedure](../researches/research-2026-12-04-adaptive-cli-presentation.md#live-acceptance-procedure)

## Phase 2.3. Apply the detected terminal theme across the CLI

Fresh-pane acceptance checked the reported theme and source, automatic styling, and shell handoff. Rex’s block scheme, a supported Ghostty launch hint or fixed configuration, and a fixed iTerm2 launch profile qualified within their tested scope. With no usable source, the automatic palette is Dark (fallback). Same-pane switching was a separate check, and both Foot modes remained exploratory. [Collector matrix](../researches/research-2026-12-04-adaptive-cli-presentation.md#terminal-theme-collector-matrix)

### Resolve the shared invocation palette

- [x] **Collect once for automatic styling.** When a command will style an eligible stream and the global choice is omitted or `auto`, read the calling session’s scheme once before the first theme-aware output. Reuse the qualified reader, palette resolver and invocation runtime. All theme-aware formatters, including the version badge, shared diagnostics, command output, Doctor text and interactive prompts, consume that palette. [Palette resolver](../../src/cli/palette.ts) · [Rex collection](../../src/cli/terminal-theme/collect.ts)
- [x] **Keep inspection independent of color output.** Standalone `doctor --terminal-theme` reports the available theme and source with an explicit palette, `--no-color`, or redirected JSON. Use the same evidence for the report and automatic palette when applicable. Preserve the supplied-luminance path, its cutoff and optional display RGB, and the existing unavailable report. [Report formatting](../../test/doctor/actions/terminal-theme.unit.test.ts) · [Doctor routing tests](../../test/doctor/commands/routing.app.test.ts)
- [x] **Verify overrides, fallback and stream eligibility.** For styling alone, explicit Light or Dark, `--no-color`, any `NO_COLOR` value, or wholly plain output must make zero reader calls. Plain stdout can coexist with styled diagnostics on terminal stderr. Verify that missing or timed-out evidence preserves the existing fallback policy and that interruption cleans up and preserves normal exit behavior.
- [x] **Exercise the built entry points.** Check omitted and explicit `auto`, global flag validation and one collection per eligible invocation. Capture the actual badge colors, a palette-sensitive command diagnostic and menu selection accent. Exercise the menu’s first key, selection and Escape against its existing input behavior. Check version startup and the first menu prompt with an unavailable reader under the bounded collection deadline. [CLI flags and badge formatting](../../test/cli-foundations/color/palette-routing.app.test.ts) · [Fresh-pane spike](../../scripts/spikes/adaptive-color-research/fresh-pane.ts)
- [x] **Use a user-supplied Ghostty launch hint.** When an eligible shell inherits `CDX_CHORES_GHOSTTY_LAUNCH_HINT=light` or `dark`, Doctor labels the theme source `Ghostty launch hint`. The hint can select the automatic palette. Without the variable, a supported fixed configuration can select it. [CLI color guide](../guides/cli-output-and-color.md#ghostty-launch-hint) · [Verification](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-launch-hint)

### Choose the auto palette from a fixed Ghostty configuration without user setup

All four fixed-configuration checks passed in Ghostty 1.4.0 on macOS. In Ghostty 1.4.0, an ordinary CLI could identify its pane, but none of the interfaces we tested could tell it whether that pane was using Light or Dark without consuming keys meant for the shell. [Pane checks](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-surface-discovery) · [Shell input trials](../researches/research-2026-12-04-adaptive-cli-presentation.md#fixed-background-scheme-trials)

For a single fixed theme, the CLI should choose its colors from Ghostty’s saved background without asking the user to edit a theme file. A launch hint takes priority over the saved background. A detected or programmatically supplied theme takes priority over the hint. An explicit `--color-theme=light` or `--color-theme=dark` always wins.

- [x] **Find the settings for this pane.** Start one Ghostty instance with a temporary default Light configuration. Start another with `--config-default-files=false --config-file=…` and an included file that sets a Dark background. From the second pane, check which files and launch options a Node.js CLI can identify without reading shell input. Expect `Dark (Ghostty configuration)` if it can identify those settings, or `Dark (fallback)` if it cannot. Using the first instance’s Light configuration fails this check. [Two-instance result](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-fixed-configuration)
- [x] **Choose Light or Dark from the saved background.** Read the theme, included files and background overrides in Ghostty’s order. Apply the existing luminance cutoff to the resulting color. With a Light configuration, a Dark hint should select Dark. Adding `--color-theme=light` should select Light. If the files are unreadable or leave the choice unclear, use the default Dark fallback when no stronger source is available. This includes paired themes when the CLI cannot tell which one is active. Verified a home-relative include of a default file in fresh Light and Dark panes. [Built include checks](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-fixed-configuration) · [Palette rules](../researches/research-2026-12-04-adaptive-cli-presentation.md#shared-palette-resolution)
- [x] **Check the first pane after launch.** Launch once with a fixed Light theme and once with a fixed Dark theme. Leave the hint unset and the theme files untouched. Test both the default and `--color-theme=auto`.
  - The built `--version` badge, a diagnostic and the first menu prompt should all use the expected palette.
  - In the tested build Doctor showed `Terminal theme  Unknown` and credited `Ghostty configuration` in the palette row and JSON `palette.origin`. The fresh-pane check below verifies the revised headline.
- [x] **Check what changes on save and on reload.** Run the CLI in a Light pane. Save a Dark background override and run the CLI again in that pane. It should now use Dark, even while the pane still displays Light. Reload Ghostty and check that both the pane and the CLI use Dark.
  - Queue `ab` before Doctor runs and send `c\n` after it exits. The next reader should receive exactly `abc\n` with the original terminal settings. In the menu, a queued navigation key should reach the first prompt exactly once.
  - The [CLI color guide](../guides/cli-output-and-color.md#ghostty-fixed-themes) covers automatic styling and the optional hint. [Built results and shell handoff](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-fixed-configuration)

### Report the theme and its source

- [x] **Use the existing collector and palette resolver.** For ordinary CLI inspection, use a verified live scheme first, then a qualified measurement of this pane’s background, a valid launch hint, or the pane’s verified fixed configuration. Credit whichever source supplied the value. Preserve the supplied-luminance path and existing programmatic styling precedence. An explicit `--color-theme` changes the palette only. Resolve once and share the result with the badge, diagnostics, commands and menu. [Resolution flow](../researches/research-2026-12-04-adaptive-cli-presentation.md#how-doctor-resolves-the-theme)
- [x] **Update both Doctor formats.** For a fixed Light theme in Ghostty, show `Terminal theme  Light (Ghostty config)` and `Palette  Light (auto)`. With `--color-theme=dark`, only the second row changes to `Palette  Dark (explicit)`. With no theme source and the default options, show `Terminal theme  Not reported` and `Palette  Dark (fallback)`. Check redirected JSON for the theme, source, reason and existing `palette.origin` values, including `ghostty-configuration`. A sourced theme has a null reason. An unavailable theme keeps `"unknown"` and its reason.
- [x] **Keep input available.** Use read-only sources accessible to ordinary Node.js processes without AppleScript, a terminal-specific tool or a custom launcher. Keep lookups bounded and verify cleanup on success, timeout and interruption. The foreground scheme query that lost keys in the controlled PTY stays disabled. [Handoff results](../researches/research-2026-12-04-adaptive-cli-presentation.md#scheme-query-handoff)

### Verify fresh panes in the built CLI

For launch profiles and fixed configurations, start an ordinary Light pane and a separate Dark pane. For Rex, use the app-owned pane and the controlled shell results below. Confirm the chosen profile or scheme independently and leave an opposite-colored peer focused. Check built Doctor text and JSON with terminal and redirected stdout. Run `--version`, a representative diagnostic and the first menu with the global option omitted and with `--color-theme=auto`. Check the actual colors and source label. Record whether setup was needed.

Queue `ab` before a noninteractive command and send `c\n` after exit. The next reader must receive exactly `abc\n` once with the original terminal settings. For the menu, queue Down once, press Return to select Data, then Escape. Verify the selection and restored shell settings.

- [x] Keep terminal-theme formatting in the regular suites. Run collector replays and real-pane checks as standalone scripts in `scripts/spikes`. [Contributor testing guide](../guides/testing.md#terminal-appearance-checks)
- [x] **Ghostty.** Recheck the revised Doctor headline in fixed Light and Dark first panes with the hint unset. Check a valid opposing launch hint and an explicit palette override separately. Both first panes passed the revised report, automatic styling and shell handoff. [Built results](jobs/2026-12-04-adaptive-cli-presentation.md#fresh-ghostty-panes)
- [x] **iTerm2.** Doctor matched the inherited launch profile to its settings suite in fresh Light and Dark panes. Both nondefault profiles passed the built report, styling, explicit override and handoff checks. Ambiguous or paired profiles supply no theme. [Built results](jobs/2026-12-04-adaptive-cli-presentation.md#fresh-iterm2-profiles)
  - [x] Checked the foreground brightness query in an ordinary shell. It consumed the queued `ab` with terminal and redirected stdout. Built Doctor preserved the full line. Keep the query disabled.
  - [x] Checked the launch hints and built fallback against Light → Dark → Light color presets in one pane. Doctor reported `Unknown` in all three states. [iTerm2 shell results](jobs/2026-12-04-adaptive-cli-presentation.md#iterm2-ordinary-shell)
- [x] **Rex.** Built Doctor reported `Rex block`, automatic styling followed the declared scheme, and shell handoff passed. A fresh Rex.app pane covered Light. A separate CLI-owned shell covered Light → Dark → Light.
  - [x] Inspected the installed server and client schemas. No read-only effective-appearance getter was exposed. A separately declared block scheme produced Light → Dark → Light with both stdout destinations. The foreground reader failed shell handoff. [Rex results](jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence)
  - [x] Compared explicit schemes and the brightness fallback in an owned block. Block inspection, terminal modes and screen exports gave the same readings across the five states. [Owned-block trial](jobs/2026-12-04-adaptive-cli-presentation.md#rex-owned-block-discovery)
  - [x] Verified the block data stream from a fresh Node.js child. Its initial theme message distinguished declared Light → Dark → Light from brightness fallback. Shell handoff passed on success, timeout and interruption. [Stream trial](jobs/2026-12-04-adaptive-cli-presentation.md#rex-block-data-stream)
  - [x] Verified the declaration in an ordinary Rex.app-owned shell through Light → Dark → Light with the peer focused and the calling background black. [App-owned pane](jobs/2026-12-04-adaptive-cli-presentation.md#rexapp-owned-shell-pane)
  - [x] Integrated the Rex reader into standalone Doctor. Both formats, redirected stdout, stale block IDs, timeout, interruption and queued input passed. [Built reader checks](jobs/2026-12-04-adaptive-cli-presentation.md#built-rex-reader)
  - [x] Verified the revised built CLI in a fresh app-owned Light pane over black, with the white peer selected. Default and explicit `auto` passed Doctor, styling, queued-line handoff and menu navigation. [Fresh Rex pane](jobs/2026-12-04-adaptive-cli-presentation.md#fresh-rex-pane)
  - [x] In a separate CLI-owned control, verified Doctor, version, a diagnostic and the menu through Light → Dark → Light. The successor received the exact queued line and menu navigation arrived once per state. [Control results](jobs/2026-12-04-adaptive-cli-presentation.md#rex-shared-styling-control)

List verified theme sources in the guide. Record fallback-only results and section reviews in the job record. [Job record](jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence)

## Phase 2.4. Consolidate terminal theme readers

Doctor and styled commands already share the Ghostty, iTerm2 and Rex readers. Move those readers out of their current locations so both callers depend on one terminal-theme directory. Use the completed checks above as the baseline for the move. Regular terminal-theme tests cover formatting with supplied values. Terminal-specific replays and real-app checks belong in standalone scripts under `scripts/spikes/`.

- [x] Move detection into `src/cli/terminal-theme/` and route command startup and Doctor through the shared collector. Keep palette selection in `palette.ts` and report formatting under Doctor. Update imports, documentation links and the Ghostty helper build entry. [Reader layout](../researches/research-2026-12-06-terminal-theme-readers.md#file-layout)
- [x] Review the [terminal spikes](../../scripts/spikes/adaptive-color-research/) against the new layout. Update source imports in the palette, Ghostty, iTerm2 and Rex replays. Check that the packaged-palette and fresh-pane scripts still use the built CLI or package, and that the [testing guide](../guides/testing.md#terminal-appearance-checks) gives the correct commands.
- [x] Check palette precedence: explicit choice, live Rex scheme, supplied theme, then the eligible terminal’s launch sources. In Ghostty, the early hint wins over config. Verify Dark fallback, Doctor’s supplied-background path, source labels and JSON origins.
- [x] Verify styling collects at most once per eligible invocation and skips collection for explicit palettes and plain output. Check redirected stdout with styled stderr, and Doctor inspection with color disabled or JSON redirected. Exercise timeout and interruption cleanup. Check that the ESM and CommonJS builds can both run the Ghostty helper.
- [x] Run the formatting tests and the existing terminal spikes for Doctor, the version badge, diagnostics, menu styling and queued shell input. Record results and the reviewed commit range in the [job record](jobs/2026-12-04-adaptive-cli-presentation.md#terminal-theme-reader-layout). Fix and recheck any findings.

## Phase 3. Reusable waiting indicator

- [x] Add the indicator under `src/cli/tui`. On an eligible TTY, begin Braille animation after a 250 ms wait and draw about every 100 ms. Reuse the terminal block and width helpers for resize and cleanup. Use the terminal foreground or an eligible palette accent. Callers retain labels, streams, cancellation, and outcomes.
- [x] Keep one first-frame deadline per uninterrupted session and draw its latest label. Make stop idempotent. A stop before the first frame leaves the cursor alone. Redirected sessions leave plain logging to the caller.
- [x] Verify timing, label changes, resize, cleanup, interruption, and redirection with controlled tests and a Node.js PTY capture. [Phase 3 evidence](jobs/2026-12-04-adaptive-cli-presentation.md#phase-3-evidence)

The Codex integrations in Phases 4 and 5 open the session at the helper call, after preparation, input, and consent.

## Phase 4. Analyzer integration

- [x] Adopt the indicator for interactive Rename cleanup and Data Query, header mapping, source-shape suggestions, and stack review, including the direct Data paths that use the analyzer presenter. Clear preparation before the Codex helper call and clear the wait before any result, fallback, error, or prompt.
- [x] Verify Rename’s grouped review and manual fallback and Data’s draft and review transitions with synthetic replies. Fast header mapping clears `Inspecting shaped source` and renders the result without a spinner frame. [Phase 4 evidence](jobs/2026-12-04-adaptive-cli-presentation.md#phase-4-evidence)

## Phase 5. Progress presenter integration

- [x] Adopt the indicator for direct Rename and for direct and interactive Markdown PDF Profile, Template, and Project helpers. Share one session across Project’s consecutive calls in both modes. Preserve plain logs and the presenter’s outcome labels. A fast direct Rename fallback prints its outcome without cursor controls.
- [x] Complete Profile and start Template before the first deadline in direct and interactive Project. The first frame uses the Template label if the session is still active at the original deadline. Cleanup precedes the summary or review.
- [x] Exercise header-text revision with nonempty intent and the real presenter. Hold revision and consent past 250 ms without animation. The replacement helper starts a fresh delay, with no frame at 249 ms and its first frame at 250 ms. Reusing that candidate opens no wait. [Phase 5 evidence](jobs/2026-12-04-adaptive-cli-presentation.md#phase-5-evidence)

## Phase 6. Follow-on progress displays

- [x] Adopt shared frames in `codex-bench` first. Show trial counts and elapsed time immediately and delay the Braille glyph by 250 ms. First matching text ends the animation and switches the status to `Streaming` where space allows. Clear before writing the report, including JSON.
- [x] Use the delayed indicator in `waitWithStatus` after `Keep waiting for installed fonts`. Preserve the discovery deadline and fallback, and clear the indicator before search or custom input. Reuse the frames in `video frames` with its existing counters, controls, pause behavior, and plain logs.
- [x] Verify benchmark, font prompt, and frame progress transitions. [Phase 6 evidence](jobs/2026-12-04-adaptive-cli-presentation.md#phase-6-evidence)

Optional `video gif` and local Profile signal-collection indicators remain separate adoption decisions.

## Phase 7. Docs Validation

- [x] Explain waiting-indicator reuse in the [TUI architecture guide](../guides/cli-tui-architecture.md#reusing-the-waiting-indicator). Show how Markdown PDF Project uses `startWaitingIndicator()` through its presenter to keep one deadline across label changes, and how `video frames` reuses `BRAILLE_WAITING_FRAMES` at its own cadence. Identify who owns the timer, request cancellation, and cleanup before the next prompt or result. [Evidence](jobs/2026-12-04-adaptive-cli-presentation.md#phase-7-evidence)
- [x] Update the [CLI color guide](../guides/cli-output-and-color.md) and affected command guides. Cover option scope, Doctor text and JSON, palette overrides and fallback. Explain that an eligible TTY can animate with `--no-color`, fast requests can finish before the first frame, and redirected streams keep each command’s plain-output behavior. Replace the [Data Query guide](../guides/data-query-codex-usage.md)’s `Thinking` description with the verified drafting and review transition.
- [x] Verify guide examples against built help or controlled CLI output, including progress transitions in the adopted workflows. Check links, anchors, formatting, and lifecycle metadata against the [documentation policy](../../DOCUMENTATION_POLICY.md). [Command guide evidence](jobs/2026-12-04-adaptive-cli-presentation.md#command-guide-verification)
- [ ] Update the [main research](../researches/research-2026-12-04-adaptive-cli-presentation.md) to distinguish the historical baseline from the shipped behavior. Replace completed evidence requests with links to the [job record](jobs/2026-12-04-adaptive-cli-presentation.md). Review the final docs against the implementation, resolve findings, and record the reviewed revision and validation there. Mark the research, plan, and job complete when the checklist and evidence agree.
