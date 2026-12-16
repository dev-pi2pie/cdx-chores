---
title: "CLI configuration"
created-date: 2026-12-14
modified-date: 2026-12-16
status: completed
agent: codex
---

## Save your usual settings

Create `cdx-chores.toml` in your [user configuration directory](#where-files-are-found) for personal defaults, or in the directory where you run the command for project preferences.

```toml
[cli]
color-theme = "auto"
no-color = false
path-style = "relative"
codex-timeout = "60s"
session-retention = "keep"

[interactive]
codex-timeout = "2m"
```

Run `cdx-chores doctor config` to check the result. A direct helper with timeout support gets one minute per request attempt. Starting the menu with `cdx-chores` or `cdx-chores interactive` gives helpers two minutes. Interactive reads the settings once at startup. Restart it after editing a file.

**Inspect unfamiliar projects before running a helper or benchmark.** A project file can select a provider, increase the number of requests or permanently delete newly created Codex sessions and their descendants. Settings alone do not activate assistance or grant consent.

## Migrating to 0.2.3-canary.5

Starting with `0.2.3-canary.5`, `--config FILE` supplements automatic User and Project preferences. To load only that file, add `--no-auto-config`. Compare both reports before running a workflow. Inherited settings can change the provider, workload or retention policy, including permanent deletion of new sessions.

An isolated file always acts as a **Preset**. Benchmark comparison flags previously replaced the file comparison. They now combine with Preset entries in argument order. This can add trials or cause a conflict. To choose all pairs on the command line, omit `case`, `codex-model` and `codex-speed` from the Preset. See [benchmark examples](codex-benchmark.md#configure-a-comparison).

## Migrating to 0.2.3-canary.7

**Check `cdx-chores doctor config` before reusing a benchmark command.** A provider, reasoning effort or retention policy you set in `[cli]` for helpers now applies to benchmarks too. This can change who receives the prompt, affect timings or permanently delete new sessions, including warm-ups.

File priority comes first. For example, Project `[cli]` with `session-retention = "delete"` overrides User `[codex-bench]` with `keep`. Set `session-retention = "keep"` in Project `[codex-bench]` to keep benchmark sessions, or run `cdx-chores codex-bench --session-retention keep` for one invocation. To leave provider and effort to Codex, [load a benchmark Preset alone](codex-benchmark.md#isolate-a-benchmark-preset).

If you read Doctor JSON, accept `shared` in `configuration.issues[].scope` for invalid values of these three `[cli]` keys. Earlier versions reported `helper`. The discovery fields `state: "shared"` and `sharedWith` still identify selections of the same file.

## Inspect and override settings

```sh
cdx-chores doctor config
cdx-chores doctor config --json
cdx-chores doctor config --config benchmark.toml
cdx-chores doctor config --no-auto-config --config benchmark.toml
cdx-chores doctor config --no-config
```

[Doctor](../../README.md#doctor) reports the selected files, effective settings, sources and issues without starting Codex or checking dependencies. The JSON report includes discovery details such as shadowed files. Exit status is `0` for a healthy configuration and `2` for configuration errors. In the menu, choose **Doctor → Configuration** to inspect the current session, including its explicit flags.

Doctor shows `[codex-bench]` in both formats only when a file declares that section (even empty) or sets a shared `[cli]` key (even if invalid). With only a valid retention setting in `[cli]`, Doctor shows one inherited pair, one warm-up and three measured trials.

Place selectors and display options before, between or after command names and around complete options. Keep each option with its value. For example, `--config benchmark.toml doctor config`, `doctor --config benchmark.toml config` and `doctor config --config=benchmark.toml` give the same report. Put `--json` after `config`. The only other local option is `--help`. Arguments after `--` cannot select files or change display settings.

Supply each global option once. Both spellings of `--config` count together, as do `--absolute` and `--abs`. Repeating a selector, theme or display switch is an error even when the values match. You can combine `--no-color` and `--color-theme`.

For `--config`, relative paths start in the working directory. On macOS and Linux, `link/../prefs.toml` follows `link` before moving to its parent. If `link` is missing or points to a regular file, the command fails. Doctor masks explicit paths containing a `..` component as `<external>` on these systems.

Doctor reports the requested discovery mode even when a search finds no file.

| Selectors | JSON mode | Files in order of increasing priority |
| --- | --- | --- |
| None | `automatic` | User, Project |
| `--config FILE` | `combined` | User, Project, named file |
| `--no-auto-config --config FILE` | `explicit` | Named file only, as a Preset |
| `--no-auto-config`, `--no-config` or both | `disabled` | None |

`--no-config` conflicts with `--config` in either order, even with `--no-auto-config`. These switches leave Codex’s own configuration in place.

For each scalar setting, a CLI flag wins regardless of position. Otherwise the highest-priority file supplying that key wins, including an explicit `false`. Missing values fall through to lower-priority files, then defaults or Codex inheritance. For example, `cdx-chores interactive --codex-timeout 45s --config alternative.toml` keeps other file preferences.

## Where files are found

Automatic discovery selects one **User** file from the first directory with a match. If you name a different **Explicit User** file with `--config`, the automatic file can still supply settings that neither the Project nor the named file overrides.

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

### Named files and shared selections

With automatic discovery enabled, selecting a reserved filename directly in the working directory makes it **Explicit Project**. In any active User search directory it is **Explicit User**, including lower-ranked directories. Project wins if the directories coincide. Naming a different file keeps both automatic files, even when the named file was shadowed during discovery.

A custom filename such as `benchmark.toml`, or a reserved name outside these directories, is a **Preset**. The CLI follows directory aliases and uses the requested final filename. A custom symlink or hard link to the project file still acts as a Preset. Adding `--no-auto-config` makes any named file a Preset.

The CLI reads and applies a shared physical file once at the highest priority. Doctor shows each selection and identifies the one supplying its values. In JSON, `source` identifies the selection, `role` distinguishes `user`, `project`, `explicit-user`, `explicit-project` and `preset`, and `sharedWith` points to the supplying source. Selecting the same file under conflicting formats is an error.

## Supported settings

Use the same keys in all three formats. Section names and keys are case-sensitive. Omit the leading `--` from flag names. All sections are optional. Omit `version` and command-specific sections such as `[rename.batch]`.

- **`[cli]`** sets [color and path display](cli-output-and-color.md) for all commands and defaults for [supported direct helpers](codex-execution-configuration.md#command-scope) and Interactive.
- **`[interactive]`** overrides [shared helper preferences](#shared-and-interactive-helper-preferences) for the menu. Direct commands ignore this section.
- **`[codex-bench]`** selects comparisons and controls runs and output. It can override the provider, reasoning effort and session retention in `[cli]`.

| Key | `cli` | `interactive` | `codex-bench` |
| --- | --- | --- | --- |
| `color-theme` | `auto`, `light`, `dark` | — | — |
| `no-color` | Boolean, default `false` | — | — |
| `path-style` | `relative` (default), `absolute` | — | — |
| `codex-model` | ID | ID | List of IDs |
| `codex-speed` | Speed | Speed | List of speeds |
| `codex-provider` | ID | ID | ID |
| `codex-reasoning-effort` | Effort | Effort | Effort |
| `codex-timeout` | Duration | Duration | — |
| `session-retention` | Mode | Mode | Mode |
| `case` | — | — | Ordered list of `MODEL=SPEED` pairs |
| `runs` | — | — | Positive integer per pair |
| `compact`, `show-token-usage` | — | — | Boolean |

Model and provider IDs preserve case. Theme, path style, speed, effort, retention and duration units accept mixed case. Use `standard`, `fast` or `ultrafast` for speed and `keep` (default), `archive` or `delete` for retention. Without an explicit effort, helpers request `low` and benchmarks let Codex choose. An explicit `low` in `[cli]` applies to both unless overridden. See [execution settings](codex-execution-configuration.md) for accepted efforts and model-specific limits.

[Timeouts](codex-timeouts-retries-and-recovery.md) default to `30s`. Use a positive integer followed by `ms`, `s` or `m`, from `1ms` through `10m`. Both `2m` and `2M` mean two minutes.

### Field precedence matrix

For each scalar, check the command flag, named file, Project and User in that order. **Within each file**, read the cell from left to right. Stop at the first explicit value, even if it matches the default. A dash means the setting is unsupported. Direct helpers use only the options they accept.

| Field | Direct helpers | Interactive | Codex Bench |
| --- | --- | --- | --- |
| `color-theme` | `[cli]` | `[cli]` | `[cli]` |
| `no-color` | `[cli]` | `[cli]` | `[cli]` |
| `path-style` | `[cli]` | `[cli]` | `[cli]` |
| `codex-model` | `[cli]` | `[interactive]` → `[cli]` | `[codex-bench]` list |
| `codex-speed` | `[cli]` | `[interactive]` → `[cli]` | `[codex-bench]` list |
| `codex-provider` | `[cli]` | `[interactive]` → `[cli]` | `[codex-bench]` → `[cli]` |
| `codex-reasoning-effort` | `[cli]` | `[interactive]` → `[cli]` | `[codex-bench]` → `[cli]` |
| `codex-timeout` | `[cli]` | `[interactive]` → `[cli]` | — |
| `session-retention` | `[cli]` | `[interactive]` → `[cli]` | `[codex-bench]` → `[cli]` |
| `case` | — | — | `[codex-bench]` |
| `runs` | — | — | `[codex-bench]` |
| `compact` | — | — | `[codex-bench]` |
| `show-token-usage` | — | — | `[codex-bench]` |

[Benchmark comparisons](#benchmark-comparisons) follow separate rules for lists and cases. Codex supplies any missing model or speed.

### Example with all three sections

**This example requests permanent deletion of all eight new benchmark sessions.** Save it as `sample.toml` and inspect it with `cdx-chores doctor config --no-auto-config --config sample.toml`. Doctor does not start Codex or check model availability.

```toml
[cli]
codex-model = "gpt-6-luna"
codex-speed = "fast"
codex-provider = "openai"
codex-reasoning-effort = "low"
codex-timeout = "30s"
session-retention = "delete"

[interactive]
codex-reasoning-effort = "medium"
session-retention = "keep"

[codex-bench]
case = ["gpt-6-luna=fast", "gpt-6.2-sol=ultrafast"]
codex-reasoning-effort = "high"
runs = 3
```

With this file alone, all three use `openai`. Direct helpers request `low` effort and `delete` retention. Interactive requests `medium` and keeps sessions. The benchmark requests `high` and uses the two listed pairs for two warm-ups and six measured trials.

For the benchmark, Doctor shows `high (preset [codex-bench])` and `delete (preset [cli])`. In JSON, both have `source: "explicit"`. Their `sourceSection` values are `"codex-bench"` and `"cli"`, respectively. Check [session cleanup results](codex-benchmark.md#manage-benchmark-sessions) after a run to see which sessions were deleted.

### Shared and Interactive helper preferences

Set shared defaults in `[cli]`. Omit `[interactive]` if the menu should use the same settings. In this example, Interactive inherits the model and speed from `[cli]` and overrides only the timeout and session retention.

```toml
[cli]
codex-model = "gpt-6-luna"
codex-speed = "fast"
codex-timeout = "30s"
session-retention = "archive"

[interactive]
codex-timeout = "2m"
session-retention = "keep"
```

| Setting | Direct helpers that support it | Interactive helpers |
| --- | --- | --- |
| Model | `gpt-6-luna` | `gpt-6-luna` |
| Speed | `fast` | `fast` |
| Timeout | `30s` | `2m` |
| Session retention | `archive` | `keep` |

**File priority comes first.** For each key, Interactive checks `[interactive]` and then `[cli]` in the named file, then repeats that search in Project and User files. For example, a Project `[cli]` timeout of `30s` overrides a User `[interactive]` timeout of `2m`. Running `cdx-chores interactive --codex-timeout 5m` overrides both for that invocation.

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

Use either `case` or a matrix of `codex-model` and/or `codex-speed` lists. Mixing them in the same benchmark section or command is an error. Only a case speed accepts `inherit`. Across User and Project files, including explicit selections, the highest-priority comparison replaces the whole lower one, even when it specifies only one axis. Preset entries and comparison flags form a new comparison together, replacing the inherited one. Other settings such as `runs` resolve separately.

Check the estimate before running a [benchmark](codex-benchmark.md#configure-a-comparison). Use `--no-compact` or `--no-show-token-usage` to turn off a display preference. Prompt files, JSON output, workflow inputs and approvals stay on the command line.

## Editor setup

JSONC permits comments and trailing commas. For a project beside a local package installation, point your editor to the bundled schema in `cdx-chores.jsonc`.

```jsonc
{
  "$schema": "./node_modules/cdx-chores/dist/schemas/cdx-chores.schema.json",
  // A direct helper keeps the shared speed.
  "cli": { "no-color": true, "path-style": "absolute", "codex-speed": "standard" },
  "interactive": { "codex-speed": "fast" }
}
```

For strict JSON, omit comments and trailing commas. For TOML, put `#:schema ./node_modules/cdx-chores/dist/schemas/cdx-chores.schema.json` on the first line. Adjust the path relative to your file. The CLI never opens or downloads schema references. See [editor associations](codex-execution-configuration.md#editor-schema) for version-pinned URLs and validation limits.

## Troubleshooting

Every loaded file must pass validation even when a flag overrides the value. Doctor marks each section `valid`, `invalid` for its own error or `blocked` when another error prevents resolution. File-wide errors and invalid `[cli]` display settings suppress all effective settings. An invalid `[cli]` provider, effort or retention policy blocks supported direct helpers, Interactive and benchmarks. An invalid helper model, speed or timeout blocks only direct helpers that use helper settings and Interactive. Both kinds of error leave valid display settings available. Errors in `[interactive]` or `[codex-bench]` affect only that command.

- **Unexpected value** — Check the source beside the key in Doctor. `[cli]` identifies a file section. A scalar CLI flag wins even when a named file supplies that key.
- **Invalid file** — Check the reported path and location. Use UTF-8, keep each file at or below 1 MiB, remove duplicate keys and use an integer token such as `2` for `runs`. A flag cannot repair a malformed file.
- **Command blocked** — Use `--no-config` to bypass file errors, then check the corrected file in isolation with `doctor config --no-auto-config --config FILE`. Help and version remain available without loading preferences.
