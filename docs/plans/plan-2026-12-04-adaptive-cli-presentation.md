---
title: "Adaptive CLI color and Codex waiting indicators"
created-date: 2026-12-04
modified-date: 2026-12-05
status: active
agent: codex
---

## Outcome and scope

Use one palette policy for standard commands and the interactive menu. Add focused terminal-theme inspection and readable Light and Dark version badges. Adopt a delayed Braille waiting indicator through the existing Codex presenters, then reuse it in selected progress displays.

Keep `picocolors` and the Node.js 22.23.5 runtime baseline. Preserve per-stream styling eligibility, canonical plain text, output destinations, exit behavior, and machine-readable payloads. Reserve live background detection for standalone `doctor --terminal-theme`. Reserve real-menu handoff tests for any later menu probing work. [Established CLI diagnostic color contract](plan-2026-08-21-cli-diagnostic-color-contract.md)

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

Built Doctor classifies supplied luminance in the formatter. Ordinary CLI invocations have no live collector. Design for an ordinary TypeScript CLI on Node.js across macOS, Linux, and Windows, without AppleScript, terminal-specific tools, or a custom launcher.

- [ ] **Choose what Doctor reports.** Record the meaning of Light and Dark when appearance and background disagree. The proposed standard follows the calling pane’s effective default background. With appearance fixed at Light and the opposite-colored pane focused, white → black → reset should yield Light → Dark → Light. If declared appearance is chosen, specify the expected result for the same black override. [Signal comparison](../researches/research-2026-12-04-adaptive-cli-presentation.md#signals-for-light-or-dark)
- [ ] **Define the collector result.** Specify the source, the observed value (RGB, luminance, or Light/Dark), and its scope (calling pane, app, profile, or desktop). Keep platform-specific access in the collector. Define when it returns unavailable, including missing capabilities and evidence from the wrong host.
- [ ] **Define resolution and reporting.** Use a shared pure resolver for supplied and live evidence. For the pane standard, classify measured luminance at source precision. Accept a terminal’s Light/Dark value only if its scope and classification rule match Doctor’s across the supported color space. Otherwise require a measurement. For declared appearance, require evidence from the chosen scope. Text and JSON use the same result and source. Missing evidence reports `Unknown` with `Background unavailable`. A palette override affects only the palette.
- [ ] **Select the first candidate and write its qualification procedure.** Start with pane RGB as the proposed signal and a disposable `OSC 11` reading as the reference. Specify how an ordinary CLI could obtain the value, what independently confirms it, and how to test input preservation. Revisit the failed foreground reader only if the candidate changes how replies are kept separate from keystrokes. [Handoff trials](../researches/research-2026-12-04-adaptive-cli-presentation.md#foreground-reply-ownership)

Close this section when the job record links the reviewed design, the expected result for the black override, and a procedure with pass and fail criteria. Live terminal results belong in the next section.

## Phase 2.3. Qualify and implement live theme inspection

- [ ] **Qualify the source.** Compare the candidate with an independent reference for its scope. Vary terminal appearance and pane background separately. Check redirected stdout, missing or inaccessible capabilities, and a different display host. Record a mismatch or timeout against that candidate and continue independent checks.
- [ ] **Verify shell handoff.** Test success, timeout, and interruption in a controlled PTY. A fresh reader must receive exactly the queued keys in order with the original terminal settings. For a TTY query, require foreground ownership and matching input and terminal stderr. Under a bounded deadline, exercise fragmented, missing, stale, competing, and late replies. Each caller must receive only its own reply, with zero reply bytes reaching the next reader after exit. Keep a failing transport disabled.
- [ ] **Integrate the qualified collector.** Enable live collection only in standalone `doctor --terminal-theme`. Route supplied measurements through the same resolver. Test the luminance boundary at `#757575` (Dark) and `#767676` (Light). Verify text and JSON, the unavailable reason, Dark fallback in `auto`, and explicit palette selection. Without exact RGB, omit the text color row and return `backgroundColor: null`. Verify zero probe writes or mode changes in ineligible sessions and zero queries from ordinary commands, `--version`, and the menu. [Measurement tests](../../test/doctor/actions/terminal-theme.unit.test.ts) · [Palette resolver](../../src/cli/palette.ts) · [Doctor routing tests](../../test/doctor/commands/routing.app.test.ts)

### Verify built Doctor in each terminal

For the pane standard, keep appearance fixed at Light, apply a black override to a white calling pane, then reset it. Keep an opposite-colored peer focused and independently confirm each state. For declared appearance, toggle Light → Dark → Light and check the black override against the recorded decision. Require matching themes and sources in text and JSON, with terminal and redirected stdout. After each run, verify the next reader’s keys and terminal settings.

- [ ] iTerm2 calling session
- [ ] Ghostty calling surface
- [ ] Rex calling shell block

Record each terminal’s signal, scope, results, tested revision, and reviewed range in the [job record](jobs/2026-12-04-adaptive-cli-presentation.md#phase-23-evidence). Check it off only after both detection and shell handoff pass. These live checks cover macOS. Record other operating systems as they are tested.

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
