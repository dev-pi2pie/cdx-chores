---
title: "CLI Output And Color"
created-date: 2026-08-22
modified-date: 2026-12-15
status: completed
agent: codex
---

## Goal

For theme selection across user, project and named files, see [CLI configuration](cli-configuration.md#inspect-and-override-settings).

Explain how `cdx-chores` uses stdout, stderr, color, and diagnostic-label emphasis so terminal users and automation can rely on the same plain-text contract.

Plain text is canonical. Removing ANSI color styling from a given view recovers the wording, spacing, and line breaks produced with color disabled. Transient terminal controls and redirected output have their own rules.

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

`--color-theme=auto|light|dark` and `--no-color` are global options. Use each once before or after command names and complete options. They can also be used with the interactive menu or `--version`. `--color-theme` selects the CLI palette for that invocation. Theme values are case-insensitive. The default `auto` uses available terminal evidence and falls back to Dark when no usable source is available. Explicit `light` or `dark` overrides the palette without changing the terminal appearance or the source Doctor reports. `--no-color` suppresses color styling on eligible streams.

For commands and Interactive startup, `--color-theme` wins over `color-theme` in the `cli` section of a configuration file. The named file takes priority over Project, then User. An explicit `auto` restores detection even when a lower-priority file selects a fixed theme. For example, a project can restore automatic detection with this `cdx-chores.toml`.

```toml
[cli]
color-theme = "auto"
```

Use `--config ./alternative.toml` to supplement automatic files, `--no-auto-config --config ./alternative.toml` to isolate it or `--no-config` to bypass file preferences. Help and version work without loading these files.

```bash
cdx-chores --color-theme=light
cdx-chores --color-theme=light --version
```

The first menu prompt uses the same palette as commands and preserves navigation typed during detection. The Light version badge uses a near-white fill, a dark name, and a darker blue version in bold italic on terminals with at least 256 colors. On terminals with fewer colors, it inverts the terminal’s defaults. The Dark badge pairs a black background with a bright white name and cyan version, including when a fresh `--version` uses the Dark fallback.

### Ghostty fixed themes

With one fixed theme and a six-digit hex background in a local Ghostty pane, run `cdx-chores --version` or any styled command as usual. The CLI reads the saved background from the theme, config or an included file. It also follows home-relative includes such as `config-file = ~/.config/ghostty/config`. This works from the first pane without a hint or theme-file edit. If you save a Dark override while the pane is Light, the next command uses Dark. Ghostty displays that change after you reload.

Doctor identifies the theme source as `Ghostty config`. The CLI checks which Ghostty process launched the pane and uses that process’s configuration directories. It recognizes a default launch and a launch with default files disabled and one absolute config file. On macOS, a custom launch path with spaces falls back because its argument boundaries are unclear. Paired themes, unsupported color formats or config syntax, unrecognized launch options and unreadable files use the Dark fallback unless a stronger source is available. Shell input stays available for the next command.

### Ghostty launch hint

A valid launch hint takes priority over the saved Ghostty configuration. A fixed CLI palette chosen through a flag or configuration file takes priority over the hint.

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

Automatic selection has been verified in the Ghostty, Rex, and iTerm2 configurations below. The evidence differs by terminal and source.

| Terminal | Source available to the CLI                               | Setup                             | After launch                                                                                                                 |
| -------- | --------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Ghostty  | Fixed theme in the calling instance’s saved configuration | None for supported fixed themes   | The next invocation sees a saved change, even before Ghostty reloads.                                                        |
| Ghostty  | `Ghostty launch hint`                                     | Opt in through the theme file     | An existing shell keeps its inherited value. With paired themes, even the first pane can inherit the wrong variant.          |
| Rex      | `Rex block` when the calling block declares a scheme      | None in a supported Rex shell     | Fresh app-owned Light passed Doctor, styling, and shell handoff. Light → Dark → Light passed in a separate controlled shell. |
| iTerm2   | `iTerm2 profile` from a fixed launch profile              | None for supported local profiles | The shell keeps its original profile name. In-session color changes can make it stale.                                       |

## Inspect a Terminal Theme

```bash
cdx-chores doctor --terminal-theme
cdx-chores doctor --terminal-theme --json
cdx-chores --color-theme=dark doctor --terminal-theme --json
```

In a Rex shell, Doctor can read the calling block’s declared Light or Dark scheme over Rex’s local connection, including when stdout is redirected. Both formats identify the source as `Rex block`. A pane can override its background independently, so this source leaves the JSON background color null. Collection preserves queued shell input.

`Terminal theme` shows the reported scheme and its source. `Palette` shows the scheme the CLI uses and how it selected it. A fresh Ghostty pane with a fixed Light theme shows the following rows.

```text
Terminal theme  Light (Ghostty config)
Palette         Light (auto)
```

With `--color-theme=dark`, the palette changes to `Dark (explicit)` and the reported terminal theme stays Light. With no usable source, Doctor shows `Not reported` and `Background unavailable`. Under `auto`, the palette is `Dark (fallback)`.

The JSON view is unstyled, including on a TTY. Top-level `theme` and `source` describe the terminal evidence. `backgroundColor` and `reason` can be `null`. The `palette` object gives `theme` and `origin`, such as `explicit`, `fallback`, `ghostty-configuration`, or `ghostty-launch-hint`. With no usable source and the default `auto`, the report is:

```json
{
  "theme": "unknown",
  "backgroundColor": null,
  "source": null,
  "reason": "Background unavailable",
  "palette": { "theme": "dark", "origin": "fallback" }
}
```

`--terminal-theme` exits before dependency discovery. Use `doctor --details` separately for dependency diagnostics. `--details` conflicts with both `--terminal-theme` and `--json`. `doctor --json` on its own produces the machine-readable dependency report.

## Save color and path preferences

```toml
[cli]
no-color = true
path-style = "absolute"
```

Use a boolean for `no-color` and either `relative` (default) or `absolute` for `path-style`. A higher-priority file can restore normal terminal detection with `no-color = false`. Selecting a palette alone never forces styling.

Use `--absolute` or `--abs` once to request absolute display for this invocation. Supplying both is a duplicate. Absolute output can reveal local paths. Display choices leave file resolution, output destinations and Doctor’s configuration path masking unchanged. To reverse a saved setting, change the winning preference or bypass files.

## When Color Appears

Color appears on a target stream only when all of these conditions are true:

- runtime color is enabled
- `NO_COLOR` is absent from the environment
- the global `--no-color` option was not supplied and the effective `no-color` preference is false
- the target stream is a TTY

Stdout and stderr are evaluated independently. Redirecting stderr makes diagnostics written to stderr plain even if stdout remains attached to a TTY:

```bash
cdx-chores rename batch ./photos --dry-run 2>diagnostics.log
```

The resulting `diagnostics.log` contains plain diagnostics without ANSI sequences. The dry run can write a plan CSV in the current directory.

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

When color is disabled, Interactive shows text suggestions and default paths without dimming them. On a TTY, prompts and progress indicators still move the cursor and clear lines.

## Waiting and Progress

The shared waiting indicator starts drawing after 250 ms while a request is still active. A fast request can finish before any Braille appears. The presenter clears the wait before handing the terminal to a result or review prompt. Redirected streams keep each workflow's plain-output policy. For example, redirected SQL drafting leaves stdout for its result, direct Markdown PDF Codex helpers keep their plain stage messages on stderr, and `video frames` keeps its throttled plain stderr progress. Existing progress displays can use their own timing and controls. See [Codex benchmark](codex-benchmark.md#write-a-json-report) and [Video frames](video-frames-usage.md#interactive-workflow-and-progress).

## Stdout, Stderr, And Automation

Human-readable command results normally use stdout. Diagnostics, warnings, and Interactive tips use stderr when their owning command defines them there. Redirect stderr when you want to keep the command result visible while saving diagnostic text separately:

```bash
cdx-chores rename batch ./photos --dry-run 2> diagnostics.log
```

Structured and machine-oriented output remains plain data and must not store ANSI presentation. Styling is applied only while rendering eligible terminal text; it does not enter JSON, saved plans, generated documents, SQL-only output, or other artifacts.

## Domain-Owned Presentation

[`doctor config`](../../README.md#doctor) and Interactive → Doctor → Configuration share a final report on stdout. Headings are bold, source labels and inherited settings are dimmed, and diagnostic codes and invalid or blocked section labels use the current error style. The report wraps long values and paths to fit the terminal. Redirected output stays plain. `doctor config --json` skips palette detection and preserves the full discovery evidence.

`video frames` prints completion or partial-output counts followed by each destination or retained-output path on its own indented line. Eligible paths use standard cyan without bold; disabling color preserves the layout and path characters. Results use stdout and partial-output diagnostics use stderr. Its active progress uses compact live stderr status in a terminal and throttled plain lines when redirected. Inspected source frames, selected frames extracted and confirmed images written are distinct counts; estimates and unknown totals never establish completion. Status clears before results, errors or the next prompt.

`codex-info`, `codex-info models`, and `codex-info providers` use the same per-stream color eligibility for their human output. Headings, IDs, and literal selection markers receive restrained emphasis; external text is escaped before styling. Both default and `--details` views remain readable as plain text, and `--json` stays unstyled even on a TTY. See [Codex Execution Configuration](codex-execution-configuration.md) for the three views, configured-provider coverage, and catalog interpretation.

Version branding, transient progress, TUI controls and hints, Doctor reports, tables, SQL review, font `Info:` rows, highlights, and command-specific remediation have dedicated renderers. Raw operational failures without a semantic label remain unlabeled.

This boundary keeps the global contract narrow: shared error, warning, and notice labels are consistent, while feature-specific reports may preserve their own established information hierarchy.
