---
title: "Adaptive CLI color and Codex waiting indicators"
created-date: 2026-12-04
modified-date: 2026-12-05
status: active
agent: codex
---

## Outcome and scope

Use one palette policy for standard commands and the interactive menu. Add focused terminal-theme inspection and readable Light and Dark version badges. Adopt a delayed Braille waiting indicator through the existing Codex presenters, then reuse it in selected progress displays.

Keep `picocolors` and the Node.js 22.23.5 runtime baseline. Preserve per-stream styling eligibility, canonical plain text, output destinations, exit behavior, and machine-readable payloads. Reserve live theme collection for standalone `doctor --terminal-theme`. Reserve real-menu handoff tests for any later menu probing work. [Established CLI diagnostic color contract](plan-2026-08-21-cli-diagnostic-color-contract.md)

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

## Phase 2.3. Qualify and implement live theme inspection

Use the collector matrix to select the next check for iTerm2, Ghostty, Rex, or Apple Terminal. Foot standalone and server mode are exploratory research. [Terminal theme collector matrix](../researches/research-2026-12-04-adaptive-cli-presentation.md#terminal-theme-collector-matrix)

- [ ] **Identify who supplies the scheme.** For each terminal, start with the calling session’s declaration. If it inherits its appearance, trace the active profile, app setting, or desktop preference on the display host. Record the underlying setting when multiple signals share it. Use environment and color depth as discovery hints and pane RGB as an optional measurement. [Signal map](../researches/research-2026-12-04-adaptive-cli-presentation.md#signals-for-light-or-dark)
- [ ] **Establish ordinary CLI access.** Identify a read-only interface an ordinary Node.js process can use without a terminal-specific tool or custom launcher. Record how it identifies the calling pane, reflects changes in that pane, and delivers its response. For an IPC candidate, identify the component that actually serves the value. A missing getter completes discovery for that interface and leaves other candidates open.
- [ ] **Verify what the signal reports.** With an opposite-colored peer focused, independently confirm Light → Dark → Light in the calling pane while its background stays black. Then pin Light and change only RGB. For an inherited signal, apply a local override and restore inheritance. Check terminal and redirected stdout, unavailable access, and a different display host. Record the scope and outcome for each candidate. [Live acceptance procedure](../researches/research-2026-12-04-adaptive-cli-presentation.md#live-acceptance-procedure)
- [ ] **Verify shell handoff.** Test success, timeout, and interruption in a controlled PTY. A fresh reader must receive exactly the queued keys in order with the original terminal settings. For a TTY query, require foreground ownership and matching input and terminal stderr. Under a bounded deadline, exercise fragmented, missing, stale, competing, and late replies. Each caller must receive only its own reply, with zero reply bytes reaching the next reader after exit. Keep a failing transport disabled.
  - [x] Replayed the foreground scheme query against a no-reader control. It consumed queued keys and accepted a stale reply. Late replies reached the next reader. [Scheme handoff results](../researches/research-2026-12-04-adaptive-cli-presentation.md#scheme-query-handoff)
- [ ] **Select a reader per terminal.** Advance a reader once its signal matches the independent reference for the calling session and its transport passes shell handoff. If none qualify, record the missing capability in the job record and keep that terminal’s built Doctor check open. Continue with the other terminals.
- [ ] **Integrate the qualified readers.** Enable live collection only in standalone `doctor --terminal-theme`. Exercise the reviewed decision table through the shared resolver and both report formats. Retain the supplied-luminance boundary at `#757575` (Dark) and `#767676` (Light), any supplied display color, and `backgroundColor: null` when color is absent. Verify the unavailable reason, palette fallback and overrides, zero probe writes or mode changes in ineligible sessions, and zero queries from ordinary commands, `--version`, and the menu. [Measurement tests](../../test/doctor/actions/terminal-theme.unit.test.ts) · [Palette resolver](../../src/cli/palette.ts) · [Doctor routing tests](../../test/doctor/commands/routing.app.test.ts)

### Verify built Doctor in each terminal

Exercise independently confirmed Light → Dark → Light states for the reported theme while another pane has focus. Check the no-RGB case and require `light` when the session declares Light over a black background. Require matching themes and sources in text and JSON with terminal and redirected stdout. Queue `ab` before inspection and send `c\n` to a fresh reader after Doctor exits. The reader must receive exactly `abc\n` with the original terminal settings.

- [ ] **iTerm2 calling session.** Identify the session and its applied appearance through a separate readback or its session settings. Pin Light while changing only RGB. The previously observed brightness-derived scheme reply cannot serve as the declaration reference.
- [ ] **Ghostty calling surface.** Find a read-only interface for the identified surface. Check its applied variant before and after a configuration reload without reading shell input.
  - [x] The `CSI ? 996 n` query returned `2 → 1 → 2` with terminal and piped stdout while the white peer held focus. The foreground reader consumed queued keys. [Fixed-background trial](../researches/research-2026-12-04-adaptive-cli-presentation.md#fixed-background-scheme-trials) · [Ghostty 1.4.0 scheme reply](https://github.com/ghostty-org/ghostty/blob/v1.4.0/src/termio/Termio.zig#L709-L727)
  - [x] Verified that fresh Node.js children inherit a distinct, stable `GHOSTTY_SURFACE_ID` in each pane. The checked Ghostty 1.4.0 interfaces exposed no getter for the applied variant. [Surface discovery](jobs/2026-12-04-adaptive-cli-presentation.md#ghostty-surface-discovery)
- [ ] **Rex calling shell block.** Verify built Doctor against the declaration on the calling block. Credit the block as the source. An omitted scheme leaves the theme unknown even when the stream includes RGB.
  - [x] Inspected the installed server and client schemas. No read-only effective-appearance getter was exposed. A separately declared block scheme produced Light → Dark → Light with both stdout destinations. The foreground reader failed shell handoff. [Rex results](jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence)
  - [x] Compared explicit schemes and the brightness fallback in an owned block. Block inspection, terminal modes and screen exports gave the same readings across the five states. [Owned-block trial](jobs/2026-12-04-adaptive-cli-presentation.md#rex-owned-block-discovery)
  - [x] Verified the block data stream from a fresh Node.js child. Its initial theme message distinguished declared Light → Dark → Light from brightness fallback. Shell handoff passed on success, timeout and interruption. [Stream trial](jobs/2026-12-04-adaptive-cli-presentation.md#rex-block-data-stream)
  - [x] Verified the declaration in an ordinary Rex.app-owned shell through Light → Dark → Light with the peer focused and the calling background black. [App-owned pane](jobs/2026-12-04-adaptive-cli-presentation.md#rexapp-owned-shell-pane)
  - [x] Integrated the Rex reader into standalone Doctor. Both formats, redirected stdout, stale block IDs, timeout, interruption and queued input passed. [Built reader checks](jobs/2026-12-04-adaptive-cli-presentation.md#built-rex-reader)
  - [ ] Complete the built Light → Dark → Light sequence in one Rex.app-owned shell with the peer focused. The app-owned Light cases and the separate block control have passed.
- [ ] **Apple Terminal.app calling tab.** Find a read-only source for the calling tab’s applied scheme that an ordinary Node.js child can use without reading shell input. Verify the reader and built Doctor against the Inspector references.
  - [x] Tested the Light profile across the background override and reset, then switched profiles Light → Dark → Light over black with the peer focused. `OSC 11` matched Inspector. `CSI ? 996 n` timed out in all six states on Terminal.app 2.15. [Query results](jobs/2026-12-04-adaptive-cli-presentation.md#apple-terminal-inspector-checks)

Record each run’s terminal, platform, signal, scope, outcome, tested revision, and reviewed range. Complete a target once built Doctor passes detection and shell handoff in that terminal. [Job record](jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence)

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
