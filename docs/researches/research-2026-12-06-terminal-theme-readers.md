---
title: "Terminal theme readers and file layout"
created-date: 2026-12-06
status: draft
agent: codex
---

## Why a shared directory?

Command startup and Doctor both import `collectTerminalTheme` from `src/cli/doctor/`. The Rex and iTerm2 readers also live under Doctor, while Ghostty’s reader lives in `src/cli/ghostty/` and its launch hint lives in `src/cli/palette.ts`. Grouping detection under `src/cli/terminal-theme/` gives both callers one place to find the supported sources. [Current collector](../../src/cli/doctor/collect-terminal-theme.ts) · [Sources and limits](research-2026-12-04-adaptive-cli-presentation.md#terminal-theme-collector-matrix)

## Names and responsibilities

A **reader** obtains evidence from one terminal. The **collector** chooses an eligible reader and returns a **reading** with the theme and its source, or no reading if the source is unavailable. The **palette** is the set of colors the CLI uses. For example, Doctor can report Light from a Rex block while an explicit `--color-theme=dark` selects the Dark palette.

## Proposed layout

```text
src/cli/
  terminal-theme/
    collect.ts            # collectTerminalTheme, shared by startup and Doctor
    reading.ts            # TerminalTheme and TerminalThemeReading
    luminance.ts          # Classify a background as Light or Dark
    iterm2-profile.ts     # Fixed background of the shell’s launch profile
    ghostty/
      hint.ts             # Local shell’s optional launch hint
      reader.ts           # Bounded config lookup, currently ghostty/palette.ts
      configuration.ts    # Read the fixed theme and background
      launch.ts           # Identify the instance and its config paths
      lookup.ts           # Child-process entry bundled as ghostty-lookup.mjs
    rex/
      reader.ts           # Read the calling block’s declared scheme
      endpoint.ts
      identity.ts
      stream.ts
  palette.ts              # Resolve the invocation palette
  colors.ts               # Apply styling on eligible streams
  doctor/terminal-theme.ts # Render the Doctor text and JSON report
```

Start a new terminal reader with one file and an explicit branch in `collect.ts`. Ghostty and Rex warrant directories because their lookups already span several files. Each reader owns its platform checks and cleanup. Startup can still read the cheap Ghostty hint synchronously, before automatic styling needs the full collector. [Startup](../../src/command.ts) · [Build entry](../../tsdown.config.ts)

## Related Plans

- [Adaptive CLI color and Codex waiting indicators](../plans/plan-2026-12-04-adaptive-cli-presentation.md)
