---
title: "Adaptive CLI color and Codex waiting indicators"
created-date: 2026-12-04
modified-date: 2026-12-05
status: active
agent: codex
---

## Outcome and scope

Use one palette policy for standard commands and the interactive menu. Add focused terminal-theme inspection and readable Light and Dark version badges. Adopt a delayed Braille waiting indicator through the existing Codex presenters, then reuse it in selected progress displays.

Keep `picocolors` and the Node.js 22.23.5 runtime baseline. In `auto`, prefer the calling session’s detected scheme for all theme-aware styling. Doctor reports the observed theme and the origin of the invocation palette. Preserve per-stream styling eligibility, canonical plain text, output destinations, exit behavior, and machine-readable payloads. [Established CLI diagnostic color contract](plan-2026-08-21-cli-diagnostic-color-contract.md)

## Related Research

- [Adaptive CLI Color and Codex Waiting Indicators](../researches/research-2026-12-04-adaptive-cli-presentation.md)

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
- [x] Report the theme and source when given a measurement, alongside the invocation’s palette and origin. With no measurement, report `Unknown` with a reason. An explicit palette still wins and `auto` falls back to Dark.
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

Implement live detection for the calling iTerm2 pane and Apple Terminal tab. For each terminal, wire the first reader that passes the appearance and shell input checks into Doctor and the existing shared `auto` palette. Verify each terminal separately in the [built CLI](#verify-live-detection-and-styling-in-iterm2-rex-and-apple-terminal). Rex already uses its block reader and still needs the full sequence in an ordinary Rex.app pane. Ghostty passed its [fixed-configuration palette checks](#choose-the-auto-palette-from-a-fixed-ghostty-configuration-without-user-setup). Both Foot modes remain exploratory. [Collector matrix](../researches/research-2026-12-04-adaptive-cli-presentation.md#terminal-theme-collector-matrix)

### Resolve the shared invocation palette

- [x] **Collect once for automatic styling.** When a command will style an eligible stream and the global choice is omitted or `auto`, read the calling session’s scheme once before the first theme-aware output. Reuse the qualified reader, palette resolver and invocation runtime. All theme-aware formatters, including the version badge, shared diagnostics, command output, Doctor text and interactive prompts, consume that palette. [Palette resolver](../../src/cli/palette.ts) · [Rex collection](../../src/cli/doctor/collect-terminal-theme.ts)
- [x] **Keep inspection independent of color output.** Standalone `doctor --terminal-theme` still reports the actual theme and source with an explicit palette, `--no-color`, or redirected JSON. Use the same evidence for the report and palette. Preserve the supplied-luminance path, its cutoff and optional display RGB, and the existing unavailable report. [Measurement tests](../../test/doctor/actions/terminal-theme.unit.test.ts) · [Doctor routing tests](../../test/doctor/commands/routing.app.test.ts)
- [x] **Verify overrides, fallback and stream eligibility.** For styling alone, explicit Light or Dark, `--no-color`, any `NO_COLOR` value, or wholly plain output must make zero reader calls. Plain stdout can coexist with styled diagnostics on terminal stderr. Verify that missing or timed-out evidence preserves the existing fallback policy and that interruption cleans up and preserves normal exit behavior.
- [x] **Exercise the built entry points.** Check omitted and explicit `auto`, global flag validation and one collection per eligible invocation. Capture the actual badge colors, a palette-sensitive command diagnostic and menu selection accent. Exercise the menu’s first key, selection and Escape against its existing input behavior. Check version startup and the first menu prompt with an unavailable reader under the bounded collection deadline. [Palette routing tests](../../test/cli-foundations/color/palette-routing.app.test.ts)
- [x] **Use a user-supplied Ghostty launch hint.** When the shell inherits `CDX_CHORES_GHOSTTY_LAUNCH_HINT=light` or `dark`, Doctor labels the selected palette `Ghostty launch hint`. Without the variable, a supported fixed configuration can select the palette. [CLI color guide](../guides/cli-output-and-color.md#ghostty-launch-hint) · [Verification](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-launch-hint)

### Choose the auto palette from a fixed Ghostty configuration without user setup

All four fixed-configuration checks passed in Ghostty 1.4.0 on macOS. In Ghostty 1.4.0, an ordinary CLI could identify its pane, but none of the interfaces we tested could tell it whether that pane was using Light or Dark without consuming keys meant for the shell. [Pane checks](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-surface-discovery) · [Shell input trials](../researches/research-2026-12-04-adaptive-cli-presentation.md#fixed-background-scheme-trials)

For a single fixed theme, the CLI should choose its colors from Ghostty’s saved background without asking the user to edit a theme file. A launch hint takes priority over the saved background. A detected or programmatically supplied theme takes priority over the hint. An explicit `--color-theme=light` or `--color-theme=dark` always wins.

- [x] **Find the settings for this pane.** Start one Ghostty instance with a temporary default Light configuration. Start another with `--config-default-files=false --config-file=…` and an included file that sets a Dark background. From the second pane, check which files and launch options a Node.js CLI can identify without reading shell input. Expect `Dark (Ghostty configuration)` if it can identify those settings, or `Dark (fallback)` if it cannot. Using the first instance’s Light configuration fails this check. [Two-instance result](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-fixed-configuration)
- [x] **Choose Light or Dark from the saved background.** Read the theme, included files and background overrides in Ghostty’s order. Apply the existing luminance cutoff to the resulting color. With a Light configuration, a Dark hint should select Dark. Adding `--color-theme=light` should select Light. If the files are unreadable or leave the choice unclear, use the default Dark fallback when no stronger source is available. This includes paired themes when the CLI cannot tell which one is active. Verified a home-relative include of a default file in fresh Light and Dark panes. [Built include checks](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-fixed-configuration) · [Palette rules](../researches/research-2026-12-04-adaptive-cli-presentation.md#shared-palette-resolution)
- [x] **Check the first pane after launch.** Launch once with a fixed Light theme and once with a fixed Dark theme. Leave the hint unset and the theme files untouched. Test both the default and `--color-theme=auto`.
  - The built `--version` badge, a diagnostic and the first menu prompt should all use the expected palette.
  - Doctor should show `Terminal theme  Unknown` and either `Light (Ghostty configuration)` or `Dark (Ghostty configuration)` in the palette row. In JSON, expect `palette.origin` to be `ghostty-configuration`, with `theme: "unknown"`, `source: null`, `backgroundColor: null` and `reason: "Background unavailable"` at the top level.
- [x] **Check what changes on save and on reload.** Run the CLI in a Light pane. Save a Dark background override and run the CLI again in that pane. It should now use Dark, even while the pane still displays Light. Reload Ghostty and check that both the pane and the CLI use Dark.
  - Queue `ab` before Doctor runs and send `c\n` after it exits. The next reader should receive exactly `abc\n` with the original terminal settings. In the menu, a queued navigation key should reach the first prompt exactly once.
  - The [CLI color guide](../guides/cli-output-and-color.md#ghostty-fixed-themes) covers automatic styling and the optional hint. [Built results and shell handoff](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-fixed-configuration)

### Qualify readers for the calling terminal

- [ ] **Identify who supplies the scheme.** For iTerm2, Rex and Apple Terminal, start with the calling session’s declaration. If it inherits its appearance, trace the active profile, app setting, or desktop preference on the display host. Record the underlying setting when multiple signals share it. Use environment and color depth as discovery hints and pane RGB as an optional measurement. [Signal map](../researches/research-2026-12-04-adaptive-cli-presentation.md#signals-for-light-or-dark)
- [ ] **Establish ordinary CLI access.** Identify a read-only interface an ordinary Node.js process can use without AppleScript, a terminal-specific tool or a custom launcher. Record how it identifies the calling pane, reflects changes in that pane, and delivers its response. For an IPC candidate, identify the component that actually serves the value. A missing getter completes discovery for that interface and leaves other candidates open.
- [ ] **Verify what the signal reports.** With an opposite-colored peer focused, independently confirm Light → Dark → Light in the calling pane while its background stays black. Then pin Light and change only RGB. For an inherited signal, apply a local override and restore inheritance. Check terminal and redirected stdout, unavailable access, and a different display host. Record the scope and outcome for each candidate. [Live acceptance procedure](../researches/research-2026-12-04-adaptive-cli-presentation.md#live-acceptance-procedure)
- [ ] **Verify shell handoff.** Test success, timeout, and interruption in a controlled PTY. A fresh reader must receive exactly the queued keys in order with the original terminal settings. For a TTY query, require foreground ownership and matching input and terminal stderr. Under a bounded deadline, exercise fragmented, missing, stale, competing, and late replies. Each caller must receive only its own reply, with zero reply bytes reaching the next reader after exit. Keep a failing transport disabled.
  - [x] In a controlled PTY, the foreground scheme reader consumed queued keys and accepted a stale reply. Late replies reached the next reader. The no-reader control preserved the keys. [Scheme handoff results](../researches/research-2026-12-04-adaptive-cli-presentation.md#scheme-query-handoff)
- [ ] **Connect the reader to Doctor and automatic styling.** Once the reader matches the calling session’s independently confirmed appearance and preserves input, use that same reading for `doctor --terminal-theme` and all theme-aware output in `auto`. Proceed to the built CLI checks. If a source fails, record which check failed and keep that terminal open while work continues on the others.

### Verify live detection and styling in iTerm2, Rex and Apple Terminal

Hold each independently confirmed Light → Dark → Light state in the same calling pane with its background black and a peer focused during detection. At each state, compare Doctor’s text and JSON with terminal and redirected stdout. Require the declared theme and source even when measured RGB is absent. Run plain `--version`, a representative styled command and the real menu without a palette override. Their colors must match the expected Light or Dark styling for that state.

For noninteractive commands, queue `ab` before collection and send `c\n` after exit. Require the successor to receive exactly `abc\n` with the original terminal settings. For the menu, verify that queued navigation reaches the first prompt exactly once and the shell regains its settings on exit.

- [ ] **iTerm2 calling pane.** Verify a live source for the pane’s selected appearance with the background held black, then pin Light and change only RGB. Wire a qualifying reader into Doctor and automatic styling.
  - [x] Checked the foreground brightness query in an ordinary shell. It consumed the queued `ab` with terminal and redirected stdout. Built Doctor preserved the full line. Keep the query disabled.
  - [x] Checked the launch hints and built fallback against Light → Dark → Light color presets in one pane. Doctor reported `Unknown` in all three states. [iTerm2 shell results](jobs/2026-12-04-adaptive-cli-presentation.md#iterm2-ordinary-shell)
- [ ] **Rex calling shell block.** Verify built Doctor against the declaration on the calling block. Credit the block as the source. An omitted scheme leaves the theme unknown even when the stream includes RGB.
  - [x] Inspected the installed server and client schemas. No read-only effective-appearance getter was exposed. A separately declared block scheme produced Light → Dark → Light with both stdout destinations. The foreground reader failed shell handoff. [Rex results](jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence)
  - [x] Compared explicit schemes and the brightness fallback in an owned block. Block inspection, terminal modes and screen exports gave the same readings across the five states. [Owned-block trial](jobs/2026-12-04-adaptive-cli-presentation.md#rex-owned-block-discovery)
  - [x] Verified the block data stream from a fresh Node.js child. Its initial theme message distinguished declared Light → Dark → Light from brightness fallback. Shell handoff passed on success, timeout and interruption. [Stream trial](jobs/2026-12-04-adaptive-cli-presentation.md#rex-block-data-stream)
  - [x] Verified the declaration in an ordinary Rex.app-owned shell through Light → Dark → Light with the peer focused and the calling background black. [App-owned pane](jobs/2026-12-04-adaptive-cli-presentation.md#rexapp-owned-shell-pane)
  - [x] Integrated the Rex reader into standalone Doctor. Both formats, redirected stdout, stale block IDs, timeout, interruption and queued input passed. [Built reader checks](jobs/2026-12-04-adaptive-cli-presentation.md#built-rex-reader)
  - [x] Verified the built CLI in an app-owned Light pane over black. Doctor passed both formats and destinations with exact queued-line handoff. The badge, command diagnostic and menu used the Light palette, and queued navigation reached the first prompt once. [Shared invocation palette](jobs/2026-12-04-adaptive-cli-presentation.md#shared-invocation-palette)
  - [x] In a separate CLI-owned control, verified Doctor, version, a diagnostic and the menu through Light → Dark → Light. The successor received the exact queued line and menu navigation arrived once per state. [Control results](jobs/2026-12-04-adaptive-cli-presentation.md#rex-shared-styling-control)
  - [ ] Complete the built Doctor Light → Dark → Light sequence in one Rex.app-owned shell with the peer focused. The app-owned Light cases and the separate block control have passed.
  - [ ] Verify automatic badge, command and menu styling across those same three states, including Light over black. Confirm shell and prompt input handoff.
- [ ] **Apple Terminal.app calling tab.** Verify a live source for the calling tab’s applied appearance that an ordinary Node.js process can read without AppleScript or terminal input. Compare the reader with Inspector through the fixed-black sequence and the Light profile’s background override.
  - [x] Tested the Light profile across the background override and reset, then switched profiles Light → Dark → Light over black with the peer focused. `OSC 11` matched Inspector. `CSI ? 996 n` timed out in all six states on Terminal.app 2.15. [Query results](jobs/2026-12-04-adaptive-cli-presentation.md#apple-terminal-inspector-checks)
  - [x] Checked the default and startup profile settings and the shell’s session ID across three Inspector-confirmed profile states. They stayed constant. Built Doctor, automatic styling and queued input were checked in the fallback path. [Ordinary tab results](jobs/2026-12-04-adaptive-cli-presentation.md#apple-terminal-ordinary-tab)

Mark each probe as its own check passes. Keep the terminal’s main checkbox open until the built CLI passes all three states in the same pane or tab, including Doctor text and JSON, visible automatic styling, and shell and menu input handoff. Record the terminal, platform, source, tested revision and results. Review the section’s commit range, fix findings, rerun affected checks and record the final reviewed range before closing the terminal’s item. [Job record](jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence)

## Phase 3. Reusable waiting indicator

- [ ] Add the indicator under `src/cli/tui`. On an eligible TTY, begin Braille animation after a 250 ms wait and draw about every 100 ms. Reuse the terminal block and width helpers for resize and cleanup. Use the terminal foreground or an eligible palette accent. Callers retain labels, streams, cancellation, and outcomes.
- [ ] Start the delay at the Codex helper call after preparation, input, and consent. Keep one first-frame deadline for an uninterrupted session and draw its latest label. Make stop idempotent. If the wait ends before the first frame, cancel the pending draw without cursor writes. Keep existing plain logs for redirected streams.
- [ ] Verify short and long waits, label changes during the delay, resize, cleanup, interruption, and redirected output with controlled timing and a captured TTY stream.

## Phase 4. Analyzer integration

- [ ] Adopt the indicator for interactive Rename cleanup and Data Query, header mapping, source-shape suggestions, and stack review. Clear preparation status before starting the Codex wait and stop before presenting a result, fallback, error, or prompt.
- [ ] Check Rename’s grouped review and manual fallback, plus Data’s draft and review transitions with synthetic responses. Include fast header mapping where `Inspecting shaped source` clears and the result or prompt appears without a spinner frame.

## Phase 5. Progress presenter integration

- [ ] Adopt the indicator for direct Rename and for direct and interactive Markdown PDF Profile, Template, and Project helpers. Pass the same session through Project’s consecutive Profile and Template calls in both modes. Preserve presenter outcomes and plain logs. Verify a fast direct Rename fallback prints its usual outcome without cursor controls.
- [ ] In interactive Project, complete Profile and start Template before the first deadline. Hold Template pending and verify that its label appears at the original deadline and clears before review.
- [ ] Reuse the Project header-text revision flow with nonempty Codex intent and the real presenter. Hold the revision prompt open past 250 ms without animation, accept consent, and keep the synthetic replacement request pending past 250 ms. Verify the first frame waits a fresh 250 ms from the replacement helper call. [Existing revision scenario](../../test/markdown-pdf/interactive/codex-authoring/page-information-lifecycle.app.test.ts)

## Phase 6. Follow-on progress displays

- [ ] Adopt shared frames in `codex-bench` first. Keep trial counts and elapsed time visible, switch from waiting animation to `Streaming` at first text, and clear progress before the report, including JSON.
- [ ] Replace the temporary status in `waitWithStatus` for `Keep waiting for installed fonts`. Preserve the discovery deadline and fallback, and clear the indicator before font search or custom input takes over. Reuse the frames in `video frames` while preserving counters, controls, pause behavior, and plain logs.
- [ ] Verify benchmark, font prompt, and frame progress transitions. Leave optional `video gif` and local Profile signal-collection indicators for separate adoption decisions.

## Phase 7. Docs Validation

- [ ] Update the [CLI color guide](../guides/cli-output-and-color.md) and affected command guides with verified behavior. Check option scope and examples, the Doctor text and JSON reports, palette fallback and overrides, and the documented progress transitions for adopted workflows.
- [ ] Verify examples against built help or controlled CLI output. Check links, anchors, formatting, and lifecycle metadata against the [documentation policy](../../DOCUMENTATION_POLICY.md). Link implementation evidence from the research and reconcile it with the plan checklist and job record.
- [ ] Review the final docs against implemented behavior, resolve findings, and record the validation and reviewed revision in the unified job record. Close the plan and job when the phase checks and recorded evidence agree.
