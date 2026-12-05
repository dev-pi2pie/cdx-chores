---
title: "CLI Output And Color"
created-date: 2026-08-22
modified-date: 2026-12-05
status: completed
agent: codex
---

## Goal

Explain how `cdx-chores` uses stdout, stderr, color, and diagnostic-label emphasis so terminal users and automation can rely on the same plain-text contract.

Color is a presentation enhancement. Plain text is canonical: removing ANSI sequences from styled output must recover the same wording, spacing, and line breaks produced when color is disabled.

## Diagnostic Presentation

The shared diagnostic roles style only the label or heading. Message bodies, remediation text, bullets, and help remain outside that emphasis.

| Role    | Example    | Dark palette      | Light palette    | Dark fallback with unknown background |
| ------- | ---------- | ----------------- | ---------------- | ------------------------------------- |
| Error   | `error:`   | Bold bright white | Bold black       | Bold terminal foreground              |
| Warning | `Warning:` | Underlined yellow | Underlined black | Underlined terminal foreground        |
| Notice  | `Tip:`     | Cyan              | Black            | Terminal foreground                   |

For example, an eligible terminal may emphasize `error:` in this output, but the option name and help remain normal text:

```text
error: unknown option '--codex-timeout'

Usage: cdx-chores [options] [command]
```

Warnings follow the same boundary:

```text
Warning: legacy Codex timeout option is deprecated.
Use --codex-docs-timeout <duration> instead.
```

The warning body and follow-up instruction retain their normal style. The terminal profile supplies the exact ANSI shades and may display bold in a brighter shade.

## Choose a Palette

`--color-theme=auto|light|dark` is global and works for standard commands, the interactive menu, and `--version`. The default is `auto`. It uses the calling session’s detected scheme when available, including the calling block’s declaration in Rex. In Ghostty it can read a fixed configuration. In a local iTerm2 pane it can read the fixed background of the profile that launched the shell. The default fallback is Dark. An explicit Light or Dark palette takes precedence.

```bash
cdx-chores --color-theme=light
cdx-chores --color-theme=light --version
```

The first menu prompt uses the same palette as commands and preserves navigation typed during detection. The Light version badge uses a near-white fill, a dark name, and a darker blue version in bold italic on terminals with at least 256 colors. On terminals with fewer colors, it inverts the terminal’s defaults. The Dark badge pairs a black background with a bright white name and cyan version, including when a fresh `--version` uses the Dark fallback.

### Ghostty fixed themes

With one fixed theme and a six-digit hex background in a local Ghostty pane, run `cdx-chores --version` or any styled command as usual. The CLI reads the saved background from the theme, config or an included file. It also follows home-relative includes such as `config-file = ~/.config/ghostty/config`. This works from the first pane without a hint or theme-file edit. If you save a Dark override while the pane is Light, the next command uses Dark. Ghostty displays that change after you reload.

Doctor identifies the theme source as `Ghostty config`. The CLI checks which Ghostty process launched the pane and uses that process’s configuration directories. It recognizes a default launch and a launch with default files disabled and one absolute config file. On macOS, a custom launch path with spaces falls back because its argument boundaries are unclear. Paired themes, unsupported color formats or config syntax, unrecognized launch options and unreadable files use the Dark fallback unless a stronger source is available. Shell input stays available for the next command.

### Ghostty launch hint

A valid launch hint takes priority over the saved configuration. An explicit `--color-theme=light` or `--color-theme=dark` always takes priority.

To supply a palette hint, add the matching line to each Ghostty theme file you use, reload the configuration, and open a new pane. The CLI accepts lowercase `light` or `dark` in a local Ghostty shell and skips the hint in SSH, tmux and GNU Screen sessions. [Ghostty environment settings](https://ghostty.org/docs/config/reference#env)

| Theme file | Line to add |
| --- | --- |
| Light | `env = CDX_CHORES_GHOSTTY_LAUNCH_HINT=light` |
| Dark | `env = CDX_CHORES_GHOSTTY_LAUNCH_HINT=dark` |

With paired Light and Dark theme files, the first pane can inherit `light` even when Ghostty opens in Dark. Reloading the configuration leaves an existing shell’s value unchanged. If the colors look wrong in that pane, use an explicit palette such as `--color-theme=dark`.

### iTerm2 launch profiles

Doctor labels a saved launch profile `iTerm2 profile`. The CLI uses the shell’s `ITERM_PROFILE` and, for an independently launched iTerm2 instance, its `IT2_SUITE`. It reads the matching profile’s saved background without reading terminal input. A profile switch or a session-only color change can leave the original shell reporting its launch profile. Open a fresh pane or choose a palette with `--color-theme`.

The lookup needs one matching profile with a fixed background. It supports opaque sRGB colors and pure black or white. Paired appearances, custom preference locations, dynamic profiles or unreadable settings leave the theme unavailable. JSON identifies a palette selected this way as `iterm2-profile`.

### Terminal compatibility

These results describe the current build. Fresh-pane support means the CLI can choose a palette when a shell starts in a Light pane or a Dark pane.

| Terminal | Source available to the CLI | Setup | After launch |
| --- | --- | --- | --- |
| Ghostty | Fixed theme in the calling instance’s saved configuration | None for supported fixed themes | The next invocation sees a saved change, even before Ghostty reloads. |
| Ghostty | `Ghostty launch hint` | Opt in through the theme file | An existing shell keeps its inherited value. With paired themes, even the first pane can inherit the wrong variant. |
| Rex | `Rex block` when the calling block declares a scheme | None in a supported Rex shell | The reader followed changes in an ordinary Rex.app pane. Fresh app-owned Light passed Doctor, styling and shell handoff. Dark passed in a separate controlled shell. |
| iTerm2 | `iTerm2 profile` from a fixed launch profile | None for supported local profiles | The shell keeps its original profile name. In-session color changes can make it stale. |
| Apple Terminal | Dark fallback in fresh Light and Dark windows | Use `--color-theme=light` or `dark` to choose the palette | The tested launch values did not identify the selected profile. |

## Inspect a Terminal Theme

```bash
cdx-chores doctor --terminal-theme
cdx-chores doctor --terminal-theme --json
```

In a Rex shell, Doctor can read the calling block’s declared Light or Dark scheme over Rex’s local connection, including when stdout is redirected. Both formats identify the source as `Rex block`. A pane can override its background independently, so this source leaves the JSON background color null. Collection preserves queued shell input.

`Terminal theme` names the source. `Palette` shows the colors the CLI uses. A fresh Ghostty pane with a fixed Light theme shows the following rows.

```text
Terminal theme  Light (Ghostty config)
Palette         Light (auto)
```

With `--color-theme=dark`, the palette changes to `Dark (explicit)` and the terminal theme stays Light. With no usable source, Doctor shows `Not reported`, the reason `Background unavailable` and the automatic palette `Dark (fallback)`. JSON keeps `theme: "unknown"` in that case. A Ghostty configuration or hint that selects the palette has the JSON origin `ghostty-configuration` or `ghostty-launch-hint`.

The inspector exits before dependency discovery. Its JSON report includes the theme, source, background color, reason, and palette. Use `--details` separately for dependency diagnostics.

## When Color Appears

Color appears on a target stream only when all of these conditions are true:

- runtime color is enabled
- `NO_COLOR` is absent from the environment
- the global `--no-color` option was not supplied
- the target stream is a TTY

Stdout and stderr are evaluated independently. Redirecting stderr makes diagnostics written to stderr plain even if stdout remains attached to a TTY:

```bash
cdx-chores rename batch ./photos --dry-run 2>diagnostics.log
```

The resulting `diagnostics.log` contains canonical plain text without ANSI sequences.

## Disable Color Explicitly

Use the global option when disabling color for one invocation:

```bash
cdx-chores --no-color rename batch ./photos --dry-run
```

Use the conventional environment variable when disabling color for a shell, script, or calling process:

```bash
NO_COLOR=1 cdx-chores rename batch ./photos --dry-run
```

The presence of `NO_COLOR` disables color; its value is not interpreted.

An empty `NO_COLOR` value also disables styling. The shared picocolors wrapper sets color eligibility explicitly, so `FORCE_COLOR` does not override this policy. See [Environment Variables](environment-variables.md) for environment controls used elsewhere in the CLI.

These controls remove ANSI styling only. They do not change canonical text, stream routing, warning cardinality, help content, exit behavior, or command workflow.

## Stdout, Stderr, And Automation

Human-readable command results normally use stdout. Diagnostics, warnings, and Interactive tips use stderr when their owning command defines them there. Redirect stderr when you want to keep the command result visible while saving diagnostic text separately:

```bash
cdx-chores rename batch ./photos --dry-run 2> diagnostics.log
```

Structured and machine-oriented output remains plain data and must not store ANSI presentation. Styling is applied only while rendering eligible terminal text; it does not enter JSON, saved plans, generated documents, SQL-only output, or other artifacts.

## Domain-Owned Presentation

`video frames` prints completion or partial-output counts followed by each destination or retained-output path on its own indented line. Eligible paths use standard cyan without bold; disabling color preserves the layout and path characters. Results use stdout and partial-output diagnostics use stderr. Its active progress uses compact live stderr status in a terminal and throttled plain lines when redirected. Inspected source frames, selected frames extracted and confirmed images written are distinct counts; estimates and unknown totals never establish completion. Status clears before results, errors or the next prompt.

`codex-info`, `codex-info models`, and `codex-info providers` use the same per-stream color eligibility for their human output. Headings, IDs, and literal selection markers receive restrained emphasis; external text is escaped before styling. Both default and `--details` views remain readable as plain text, and `--json` stays unstyled even on a TTY. See [Codex Execution Configuration](codex-execution-configuration.md) for the three views, configured-provider coverage, and catalog interpretation.

Version branding, transient progress, TUI controls and hints, Doctor reports, tables, SQL review, font `Info:` rows, highlights, and command-specific remediation have dedicated renderers. Raw operational failures without a semantic label remain unlabeled.

This boundary keeps the global contract narrow: shared error, warning, and notice labels are consistent, while feature-specific reports may preserve their own established information hierarchy.
