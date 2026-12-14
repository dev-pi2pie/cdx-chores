---
title: "CLI configuration"
created-date: 2026-12-14
modified-date: 2026-12-14
status: completed
agent: codex
---

## Save your usual settings

Create `cdx-chores.toml` in your [user configuration directory](#where-files-are-found) for personal defaults, or in the directory where you run the command for project preferences.

```toml
[cli]
color-theme = "auto"
codex-timeout = "60s"
session-retention = "keep"

[interactive]
codex-timeout = "2m"
```

Run `cdx-chores doctor config` to check the result. A direct helper with timeout support gets one minute per request attempt. Starting the menu with `cdx-chores` or `cdx-chores interactive` gives helpers two minutes. Interactive reads the settings once at startup. Restart it after editing a file.

**Inspect unfamiliar projects before running a helper or benchmark.** A project file can select a provider, increase the number of requests or permanently delete newly created Codex sessions and their descendants. Settings alone do not activate assistance or grant consent.

## Inspect and override settings

```sh
cdx-chores doctor config
cdx-chores doctor config --json
cdx-chores --config ./alternative.toml doctor config
cdx-chores --no-config doctor config
```

[Doctor](../../README.md#doctor) reports the selected files, effective settings, sources and issues without starting Codex or checking dependencies. The JSON report includes discovery details such as shadowed files. Exit status is `0` for a healthy configuration and `2` for configuration errors. In the menu, choose **Doctor → Configuration** to inspect the current session, including its explicit flags.

Place file selectors before the command. Choose at most one per invocation.

For `--config`, relative paths start in the working directory. On macOS and Linux, `link/../prefs.toml` follows `link` before moving to its parent. If `link` is missing or points to a regular file, the command fails. Doctor masks explicit paths containing a `..` component as `<external>` on these systems.

| Mode | Highest to lowest priority for each preference |
| --- | --- |
| Automatic | Explicit flags → project file → user file → defaults |
| `--config <path>` | Explicit flags → named file → defaults |
| `--no-config` | Explicit flags → defaults |

For example, save the opening example as `alternative.toml`. The first command below keeps its theme and retention settings while overriding the timeout. The second forces retention alone with automatic discovery. The third bypasses all `cdx-chores` files. Each leaves Codex’s own configuration in place.

```sh
cdx-chores --config ./alternative.toml interactive --codex-timeout 45s
cdx-chores interactive --session-retention keep
cdx-chores --no-config interactive
```

## Where files are found

For **user settings**, the first directory with a matching file wins. Only one user file contributes settings.

| Priority | macOS, Linux and Linux Node.js in WSL | Windows Node.js |
| ---: | --- | --- |
| 1 | `~/.config/cdx-chores/` | `%USERPROFILE%\.config\cdx-chores\` |
| 2 | `~/.config/` | `%USERPROFILE%\.config\` |
| 3 | — | `%APPDATA%\cdx-chores\` |
| 4 | — | `%APPDATA%\` |

If `HOME` or `USERPROFILE` is unavailable or invalid, the CLI tries the operating system’s home directory. On Windows, an unavailable or invalid `APPDATA` falls back to `AppData\Roaming` under the resolved profile.

A valid [`XDG_CONFIG_HOME`](environment-variables.md#configuration-discovery) replaces the entire list. Use an absolute Unix path or a fully qualified Windows drive or UNC path. Empty and relative values, including Windows paths such as `\Config`, are ignored. The CLI checks the override’s `cdx-chores` subdirectory first, then the root itself. A valid override with no matching file leaves user settings empty.

For **project settings**, the CLI checks only the current working directory. It never searches parent directories.

Within each directory the order is `cdx-chores.toml`, `cdx-chores.jsonc`, then `cdx-chores.json`. Directory priority comes first, so a nested user JSON file beats a flat user TOML file. A malformed or unreadable selection requires attention. The CLI does not silently switch to a lower-priority file.

## Supported settings

Use the same keys in all three formats. Section names and keys are case-sensitive. Omit the leading `--` from flag names. All sections are optional. Omit `version` and command-specific sections such as `[rename.batch]`.

- **`[cli]`** sets the [terminal theme](cli-output-and-color.md) for all commands and defaults for [supported direct helpers](codex-execution-configuration.md#command-scope) and Interactive.
- **`[interactive]`** overrides individual helper settings within the same file. For each key the menu checks project `[interactive]`, project `[cli]`, user `[interactive]`, then user `[cli]`. A direct command ignores `[interactive]`.
- **`[codex-bench]`** has independent execution and display settings. It never inherits helper preferences from `[cli]`.

| Key | `cli` | `interactive` | `codex-bench` |
| --- | --- | --- | --- |
| `color-theme` | `auto`, `light`, `dark` | — | — |
| `codex-model` | ID | ID | List of IDs |
| `codex-speed` | Speed | Speed | List of speeds |
| `codex-provider` | ID | ID | ID |
| `codex-reasoning-effort` | Effort | Effort | Effort |
| `codex-timeout` | Duration | Duration | — |
| `session-retention` | Mode | Mode | Mode |
| `case` | — | — | Ordered list of `MODEL=SPEED` pairs |
| `runs` | — | — | Positive integer per pair |
| `compact`, `show-token-usage` | — | — | Boolean |

Model and provider IDs preserve case. Theme, speed, effort, retention and duration units accept mixed case. Use `standard`, `fast` or `ultrafast` for speed and `keep` (default), `archive` or `delete` for retention. Helpers default to `low` effort. Benchmarks inherit effort from Codex. See [execution settings](codex-execution-configuration.md) for accepted efforts and model-specific limits.

[Timeouts](codex-timeouts-retries-and-recovery.md) default to `30s`. Use a positive integer followed by `ms`, `s` or `m`, from `1ms` through `10m`. Both `2m` and `2M` mean two minutes.

## Benchmark comparisons

This `cdx-chores.json` selects two pairs. Replace the example IDs with supported models. Doctor estimates two warm-ups and four measured trials.

```json
{
  "codex-bench": {
    "case": ["model-a=fast", "model-b=inherit"],
    "runs": 2,
    "compact": true
  }
}
```

Use either `case` or a matrix of `codex-model` and/or `codex-speed` lists. Mixing them in the same benchmark section or command is an error. Only a case speed accepts `inherit`. A higher-priority selection replaces the whole comparison, even when it specifies only one axis. Other settings such as `runs` resolve separately.

Check the estimate before running a [benchmark](codex-benchmark.md#configure-a-comparison). Use `--no-compact` or `--no-show-token-usage` to turn off a display preference. Prompt files, JSON output, workflow inputs and approvals stay on the command line.

## Editor setup

JSONC permits comments and trailing commas. For a project beside a local package installation, point your editor to the bundled schema in `cdx-chores.jsonc`.

```jsonc
{
  "$schema": "./node_modules/cdx-chores/dist/schemas/cdx-chores.schema.json",
  // A direct helper keeps the shared speed.
  "cli": { "codex-speed": "standard" },
  "interactive": { "codex-speed": "fast" }
}
```

For strict JSON, omit comments and trailing commas. For TOML, put `#:schema ./node_modules/cdx-chores/dist/schemas/cdx-chores.schema.json` on the first line. Adjust the path relative to your file. The CLI never opens or downloads schema references. See [editor associations](codex-execution-configuration.md#editor-schema) for version-pinned URLs and validation limits.

## Troubleshooting

- **Unexpected value** — Check the source beside the key in Doctor. `[cli]` identifies a file section. A CLI flag wins even when a named file supplies that key.
- **Invalid file** — Check the reported path and location. Use UTF-8, keep each file at or below 1 MiB, remove duplicate keys and use an integer token such as `2` for `runs`. A flag cannot repair a malformed file.
- **Command blocked** — Use `--no-config` to bypass file errors, then check the corrected file with `--config <path> doctor config`. Help and version remain available without loading preferences.
