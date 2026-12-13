---
title: "Unified CLI configuration and Doctor diagnostics"
created-date: 2026-12-13
status: in-progress
agent: codex
---

## Goal

Let users start `cdx-chores` with their usual Interactive preferences, override individual settings for a project and inspect where each value came from. Keep helper preferences independent of benchmark comparisons.

This design covers [configuration precedence](#configuration-precedence), [flag support](#flag-support-matrix), [session retention presentation](#session-retention-presentation) and [`doctor config`](#doctor-configuration-inspection). Implementation and verification are pending. The [environment guide](../guides/environment-variables.md) describes current controls. This research takes up the file configuration work identified in [Codex execution research](research-2026-08-21-codex-execution-configuration.md#codex-information-discovery).

## Current Behavior

In a TTY, [bare startup](../../src/command.ts) opens the menu directly. The [explicit Interactive command](../../src/cli/commands/index.ts) first parses execution and timeout options. Both enter the same [Interactive session](../../src/cli/interactive/session.ts). The [path prompt](../../src/cli/prompts/path-config.ts) reads its own environment settings. A loader attached only to the explicit command would miss the primary use case.

The [option definitions](../../src/cli/options/codex-execution-option.ts) and [benchmark command](../../src/cli/commands/codex-bench.ts) already assign different meanings to the same flags.

| Setting | [Interactive and supported helpers](../guides/codex-execution-configuration.md#command-scope) | [Codex benchmark](../guides/codex-benchmark.md#run-a-comparison) |
| --- | --- | --- |
| Model and speed | One of each, omitted values inherit from Codex | Repeated values form a matrix, or repeated `--case` entries specify ordered pairs |
| Provider and reasoning effort | One of each, reasoning defaults to `low` | One of each for the invocation, reasoning inherits from Codex |
| [Timeout](../guides/codex-timeouts-retries-and-recovery.md) | Per request attempt where supported | No `--codex-timeout` option |

The [current validators](../../src/utils/codex-execution.ts) require lowercase speed and reasoning values. The accepted efforts match the `ModelReasoningEffort` type in [`@openai/codex-sdk` 0.177.4](../../bun.lock) at the time of review. Neither `--codex-reasoning-effort` nor `--codex-speed` accepts the literal `inherit`. In `--case model-a=inherit` it applies only to that case's speed.[^cases]

The [benchmark CLI tests](../../test/codex-benchmark/benchmark-cli.codex.test.ts) cover conflicts before inference. A parser check with the benchmark action replaced by a capture function confirmed that the CLI rejects `--case` with either matrix flag in both argument orders, even for identical model IDs or speeds. The parser accepted repeated cases with a single provider, effort and run count.

The [theme parser](../../src/cli/palette.ts) and [session retention validator](../../src/utils/codex-session-retention.ts) also require lowercase values today. The proposed [normalization policy](#value-normalization-policy) accepts mixed capitalization while preserving the existing choices.

The [current timeout guide](../guides/codex-timeouts-retries-and-recovery.md#duration-syntax) requires lowercase units. The [parser tests](../../test/cli-foundations/options/codex-timeout.unit.test.ts) explicitly reject `30S`. The proposed [Codex timeout rules](#codex-timeout-units) revise that decision.

## Settled Decisions

### Use public flags as the vocabulary

Configuration files are **versionless**. Start with the relevant command sections. The running `cdx-chores` package determines which sections, keys, values and combinations it accepts. Treat a top-level `version` key like any other unknown root key.

Use the command's long flag name without the leading `--`. Preserve the flag's command scope, accepted values and repetition rules. For example, `codex-model` takes one ID in Interactive and an ordered list in the benchmark. Each command has its own section. There is no shared `[codex]` section or per-setting `reset` key.

Keep [path prompt controls](../guides/environment-variables.md#interactive-path-prompts) and executable selection in the environment. Preserve [color suppression](../guides/cli-output-and-color.md#disable-color-explicitly), Codex authentication and `CODEX_HOME`. Only existing, documented environment variables with equivalent preferences participate in precedence.

### Configuration precedence

**Priority 1 is highest.** First select which files to load. Then resolve each preference by source. `--config` selects a file. An explicit option such as `--codex-model` overrides the corresponding value in that file for this invocation.

#### Select or bypass files for one invocation

| File mode | Interactive example | Files consulted |
| --- | --- | --- |
| Automatic | `cdx-chores` or `cdx-chores interactive` | At most one user file and one project file |
| Explicit | `cdx-chores --config ./alternative.toml` | Only the named file |
| Disabled | `cdx-chores --no-config` | No `cdx-chores` configuration files |

Both global flags skip automatic discovery. Reject using them together or repeating `--config`. The process environment and Codex's own configuration remain in effect. Display flags such as `--no-color` and `--absolute` leave the file mode unchanged.

An explicit file may have any basename with a [supported extension](#filename-extension-priority). Accept absolute paths and resolve relative paths from the invocation's working directory. Report a missing, unreadable or unsupported file without falling back to automatic discovery. Apply the same [validation rules](#validation-scope) in automatic and explicit modes.

#### User directory priority

Use `process.platform` from the [CLI runtime](../../src/command.ts) to select the column for the running Node.js binary.[^node] Linux Node.js under WSL follows the Unix order. Windows Node.js follows the Windows order even when launched from WSL or Git Bash. On Windows, the profile's `.config` directories take priority over roaming application data.[^windows]

| Priority | macOS, Linux and WSL | Windows |
| ---: | --- | --- |
| 1 | `~/.config/cdx-chores` | `%USERPROFILE%\.config\cdx-chores` |
| 2 | `~/.config` | `%USERPROFILE%\.config` |
| 3 | — | `%APPDATA%\cdx-chores` |
| 4 | — | `%APPDATA%` |

A valid `XDG_CONFIG_HOME` replaces the entire user directory list, even if neither directory below contains a matching file. Ignore empty or relative overrides.[^xdg] The design extends this rule to fully qualified Windows roots.

| Priority | macOS, Linux and WSL | Windows |
| ---: | --- | --- |
| 1 | `$XDG_CONFIG_HOME/cdx-chores` | `%XDG_CONFIG_HOME%\cdx-chores` |
| 2 | `$XDG_CONFIG_HOME` | `%XDG_CONFIG_HOME%` |

#### Filename extension priority

**Directory priority comes first.** Try the filenames in the order below. Move to the next user directory only if none matches. Stop at the first match. Shadowed files supply no settings, even when the selected file omits a key.

| Priority | Filename | Format |
| ---: | --- | --- |
| 1 | `cdx-chores.toml` | TOML |
| 2 | `cdx-chores.jsonc` | JSONC |
| 3 | `cdx-chores.json` | JSON |

For the project file, independently check the same filenames in the invocation's working directory (`$PWD`) only. Never search ancestors or subdirectories. An XDG override affects only user discovery.

#### Source priority

For each [configurable preference](#flag-support-matrix), read the selected mode's column from top to bottom. Use the first source that supplies a value.

| Priority | Automatic | Explicit (`--config <path>`) | Disabled (`--no-config`) |
| ---: | --- | --- | --- |
| 1 | Explicit CLI options | Explicit CLI options | Explicit CLI options |
| 2 | Project file | Named file | Environment |
| 3 | User file | Environment | Built-in defaults |
| 4 | Environment | Built-in defaults | — |
| 5 | Built-in defaults | — | — |

**Only explicitly supplied preference flags have priority 1.** Settings loaded through `--config <path>` have priority 2. Parser defaults never override file settings. An omitted key preserves the lower-priority value. An explicit `false` overrides `true`. [Benchmark selection](#benchmark-selection-compatibility) treats the model and speed comparison as one choice.

**Automatic mode.** The user file sets model `model-a`, speed `fast` and timeout `60s` in `[interactive]`. The project file sets only model `model-b`. Both `cdx-chores` and `cdx-chores interactive` use `model-b`, `fast` and `60s`.

**Explicit mode.** `--config <path>` selects one file and skips automatic user and project discovery. Explicit CLI options override the corresponding preferences in that file for the current invocation.

Suppose `alternative.toml` contains these Interactive preferences.

```toml
[interactive]
codex-model = "model-a"
codex-speed = "fast"
codex-timeout = "60S"
```

The following command overrides only the model.

```sh
cdx-chores --config ./alternative.toml interactive --codex-model model-c
```

| Preference | `alternative.toml` | Explicit CLI option | Effective value |
| --- | --- | --- | --- |
| `codex-model` | `model-a` | `--codex-model model-c` | **`model-c`** |
| `codex-speed` | `fast` | — | `fast` |
| `codex-timeout` | `60S` | — | `1m` |

The session keeps the file's speed and timeout. Doctor [formats the same 60-second duration](#codex-timeout-units) as `1m`. The command leaves `alternative.toml` unchanged.

#### Unavailable roots and inspection errors

Accept absolute Unix roots and fully qualified Windows drive or UNC roots.[^paths] Without a valid XDG override, use `HOME` on Unix or `USERPROFILE` on Windows. If the variable is missing, empty or unusable, try the operating system's home directory through Node.[^home] If that lookup also fails, omit home-based candidates. Never resolve an unavailable root relative to the working directory.

On Windows, use a valid `APPDATA` even if the profile is unavailable. If `APPDATA` is missing, empty or unusable, try `AppData\Roaming` under the resolved profile. Doctor identifies whether a root came from an environment variable, the operating system or the conventional roaming path. If no user root is available, report that state and continue project discovery.

Continue past absent files and directories. If a permission or I/O error prevents checking a higher-priority candidate, stop that search and fail normal execution. Doctor reports the affected scope, aliased path and error. Once a file is selected, errors checking shadowed candidates cannot change that selection.

### Flag support matrix

**User, project and explicit files support the same keys and values.** The section columns show which values each section accepts. A dash means the section rejects the key. Global preferences apply across commands. The final column summarizes the [value normalization policy](#value-normalization-policy).

| CLI option | `[cli]` | `[interactive]` | Direct helper sections | `[codex-bench]` | Case sensitivity |
| --- | --- | --- | --- | --- | --- |
| `--color-theme` | `auto`, `light` or `dark` | — | — | — | [Insensitive](#color-theme-resolution) |
| `--codex-model` | — | Model ID | Model ID | List of model IDs | Sensitive |
| `--codex-speed` | — | One speed | One speed | List of speeds | [Insensitive](#codex-speed-and-reasoning-effort) |
| `--codex-provider` | — | Provider ID | Provider ID | Provider ID | Sensitive |
| `--codex-reasoning-effort` | — | One effort | One effort | One effort | [Insensitive](#codex-speed-and-reasoning-effort) |
| `--codex-timeout` | — | Duration | Duration | — | [Insensitive (units)](#codex-timeout-units) |
| `--session-retention` | — | One mode | One mode | One mode | [Insensitive](#session-retention-presentation) |
| `--case` | — | — | — | Ordered list of `MODEL=SPEED` pairs | `MODEL` sensitive, `SPEED` insensitive (including `inherit`) |
| `--runs` | — | — | — | Positive integer per pair occurrence | N/A |
| `--compact` | — | — | — | Boolean | N/A |
| `--show-token-usage` | — | — | — | Boolean | N/A |

**Benchmark conflict.** Reject `--case` with either `--codex-model` or `--codex-speed` on the same command line. The same rule applies to the corresponding keys within one file. Across sources, the [higher-priority selection replaces the entire comparison](#benchmark-selection-compatibility).

Direct helper sections follow the [commands that expose the shared execution options](../guides/codex-execution-configuration.md#command-scope). Use `[rename.file]`, `[rename.batch]`, `[data.query.codex]`, `[data.stack]`, `[md.pdf-profile.codex]`, `[md.pdf-template.codex]` or `[md.pdf-project.codex]`. JSON and JSONC use nested objects for these paths. Configuring a helper leaves its existing activation and consent requirements in place.

Explicit lists use arrays even for one entry.

#### Invocation-only options

The matrix lists every proposed file preference. Keep other controls on the CLI, including the following groups.

| Scope | CLI-only controls | Reason |
| --- | --- | --- |
| Startup | Proposed `--config` and `--no-config` | Select files before reading preferences. |
| Global output and inspection | `--absolute` (`--abs`), `--no-color`, `--help`, `--version`, Doctor's `--details` and `--terminal-theme` | Choose how to display or inspect this invocation. |
| Benchmark prompt | `--prompt-file`, `--show-prompt` | Keep prompt input and disclosure explicit. The [built-in sample](../guides/codex-benchmark.md#set-the-workload) stays fixed. |
| Machine output | `--json` | Request machine-readable output explicitly. Benchmark JSON still takes priority over `compact`. |
| Workflow actions | Inputs, outputs, approvals, write and cleanup options, helper activation such as `--codex` or `--codex-assist` | Choose the work to perform on each invocation. |
| Rename analyzers | [Analyzer-specific timeouts, retries and batch sizes](../../src/cli/commands/rename/codex-options.ts) | Keep these controls local to the rename invocation. |

Use the positive boolean key in files. The proposed `--no-compact` and `--no-show-token-usage` flags turn off the corresponding benchmark preferences for one invocation. Reject simultaneous positive and negative forms of the same flag. An omitted flag leaves the configured value intact.

### Value normalization policy

Apply the same rules to CLI arguments and to each selected TOML, JSONC or JSON file. Normalize and validate each source independently before resolving [precedence](#source-priority). Keep flag names, section names and configuration keys case-sensitive.

- **Predefined choices.** Accept any capitalization of the supported theme, speed, reasoning effort and session retention values. Convert them to lowercase before validation. Reject unknown values and aliases.
- **Identifiers and paths.** Preserve the case of model IDs, provider IDs and file paths.
- **Structured values.** In `MODEL=SPEED`, normalize only the speed, including `inherit`. For [Codex timeouts](#codex-timeout-units), accept mixed-case units and convert the duration to milliseconds. File booleans and run counts must be native booleans and integers.

Use canonical lowercase choices internally and in Doctor's text and JSON reports. Preserve the winning source even when two inputs differ only in capitalization. Leave the original files unchanged.

### Color theme resolution

Accept `auto`, `light` and `dark` for `--color-theme` and the `color-theme` key in `[cli]`.

Resolve the choice by [source priority](#source-priority) before selecting the [invocation palette](research-2026-12-04-adaptive-cli-presentation.md#shared-palette-resolution). An omitted key leaves lower-priority choices in effect. An explicit `auto` overrides them. If no source specifies a choice, use `auto`.

| Effective choice | Palette selection |
| --- | --- |
| `auto` | Use available terminal evidence. Fall back to Dark if no source reports a usable theme. |
| `light` | Use Light directly and skip automatic detection for styling. |
| `dark` | Use Dark directly and skip automatic detection for styling. |

For example, a user file with `color-theme = "Light"` selects Light even in a dark terminal. A project file with `color-theme = "AUTO"` restores detection. If detection fails, the palette is Dark. Passing `--color-theme LiGhT` selects Light for that invocation. [Color suppression](../guides/cli-output-and-color.md#when-color-appears) still applies independently to each stream.

`doctor config` reports the canonical lowercase choice and its winning source in text and JSON. In the project example without the CLI override, it reports `auto` from the project. [`doctor --terminal-theme`](../guides/cli-output-and-color.md#inspect-a-terminal-theme) separately explains the terminal evidence and resulting palette, such as `Dark (fallback)`.

### Codex speed and reasoning effort

Apply the [normalization policy](#value-normalization-policy) to individual options and every entry in a benchmark speed list. For `case`, split at the last `=` first. For example, `Team=ModelA=FAST` requests `fast` for `Team=ModelA`. Leave Codex's own `config.toml` and any inherited values to Codex.

**Reasoning effort.** Accept `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, `ultra` and `persistent`. For example, `XHigh` becomes `xhigh` and `super-high` remains invalid. Pass the canonical value as `modelReasoningEffort` to the [SDK helper](../../src/adapters/codex/shared.ts) or as `effort` on the [benchmark turn](../../src/adapters/codex/benchmark/index.ts). The [Codex configuration reference](https://developers.openai.com/codex/config-reference/) describes how available efforts and service tiers depend on the selected model.

**Speed.** Keep the existing [helper configuration](../../src/adapters/codex/shared.ts) and [benchmark catalog lookup](../../src/adapters/codex/benchmark/catalog.ts). The public choices remain `standard`, `fast` and `ultrafast`. Reject transport values such as `default` and `priority` as user input.

| Canonical speed | SDK helper `config.service_tier` | Benchmark `serviceTierForTurn` |
| --- | --- | --- |
| `standard` | `default` | `default` |
| `fast` | `fast` | Advertised Fast tier ID, typically `priority` |
| `ultrafast` | `ultrafast` | Advertised Ultrafast tier ID |
| Inherited | Omit the override | Omit the override |

Preserve the tier ID returned by the catalog. If the model does not advertise a requested Fast or Ultrafast tier, the benchmark still reports it as unavailable.

**Inheritance.** Apply defaults only after [source priority](#source-priority) and [benchmark selection](#benchmark-selection-compatibility) have been resolved. Omitted model, provider and speed delegate to Codex. With no effective reasoning override, Interactive and direct helpers request `low`, while the benchmark omits `effort` on every turn. Accept `inherit` in any capitalization only as the speed in a benchmark case. Reject it as a standalone speed, a matrix entry or a reasoning effort.

### Codex timeout units

The [original timeout research](research-2026-07-05-codex-timeout-configuration.md#shared-base-timeout-contract) required an explicit unit. The [implementation plan](../plans/plan-2026-08-21-codex-request-timeout-contract.md#unit-ambiguity) explains why a bare number could be ambiguous for users accustomed to the legacy millisecond flags. Its [duration grammar](../plans/plan-2026-08-21-codex-request-timeout-contract.md#duration-grammar) also rejected uppercase units. This proposal relaxes only capitalization. Every duration still names its unit unambiguously.

Accept one positive integer immediately followed by one of the following units. Both `m` and `M` mean minutes. Hours are unsupported.

| Unit | Accepted spellings | Example | Milliseconds |
| --- | --- | --- | ---: |
| Milliseconds | `ms`, `mS`, `Ms`, `MS` | `250Ms` | 250 |
| Seconds | `s`, `S` | `60S` | 60,000 |
| Minutes | `m`, `M` | `2M` | 120,000 |

Apply the rule to `--codex-timeout` and its file key `codex-timeout`, plus the CLI-only rename flags `--codex-images-timeout` and `--codex-docs-timeout`. Preserve [analyzer-specific precedence](../guides/codex-timeouts-retries-and-recovery.md#rename-shared-and-scoped-timeouts) and the [legacy numeric millisecond options](../guides/codex-timeouts-retries-and-recovery.md#legacy-rename-millisecond-options). The independent benchmark deadlines and [video frame interval syntax](../guides/video-frames-usage.md#selection-and-sampling) stay unchanged.

Keep the [existing limits](../../src/utils/codex-timeout.ts) of `1ms` through `10m` (600,000 milliseconds), inclusive, with a `30s` default **per request attempt**. Preserve the [shared parser's](../../src/cli/options/codex-timeout.ts) integer syntax, overflow checks and rejection of repeated flags. Continue rejecting bare numbers, zero, negatives, decimals, whitespace, compound durations and unknown units.

Lowercase the unit before validation and multiplier selection so `1S` converts to 1,000 milliseconds and `1MS` to one millisecond. Pass the resulting integer to existing consumers. In text and JSON, Doctor uses [`formatCodexTimeoutDuration`](../../src/utils/codex-timeout.ts) to show the largest exact unit in lowercase, preserving the winning source.

When this ships, update the [duration syntax guide](../guides/codex-timeouts-retries-and-recovery.md#duration-syntax) and replace the [test that rejects `30S`](../../test/cli-foundations/options/codex-timeout.unit.test.ts) with a check that it resolves to 30,000 milliseconds. Keep the original research and completed plan as records of the earlier decision.

### Validation scope

Validate each selected file independently before applying overrides. Explicit CLI arguments cannot repair a configuration error. Automatic discovery may find no files. Once a file is selected, a read, parsing or validation failure never triggers fallback to another file.

| Failure | Normal execution | Doctor inspection |
| --- | --- | --- |
| Discovery or read error, malformed file, duplicate key, invalid root structure, unknown root key or unknown section | Block every command that loads the file | Report the failure and continue inspecting other readable sources |
| Invalid global `[cli]` preference | Block all commands using these preferences | Report the issue and suppress effective settings |
| Unknown key, wrong type, unsupported value, disallowed preference or conflicting options inside a known command section | Block only that command and its aliases | Check every section and identify the affected command |

For example, a conflict in `[codex-bench]` blocks the benchmark even with a valid CLI selection. Both Interactive entry points and unrelated direct commands remain usable. An error in `[interactive]` blocks both menu entry points. Help, version, standalone Doctor and `--no-config` remain available for recovery.

### Keep helper and benchmark settings independent

Use `[cli]` for global preferences and a section per canonical command path. Apply `[interactive]` throughout the menu session, including when entering a workflow that also has a direct command. Apply `[rename.batch]` only to direct `rename batch` and its alias `batch-rename`. Keep `codex-info` focused on Codex's own configuration.

This example user file shows how scalar and repeatable flags map to TOML.

```toml
[cli]
color-theme = "auto"

[interactive]
codex-model = "model-a"
codex-speed = "fast"
codex-reasoning-effort = "low"
codex-timeout = "60s"
session-retention = "Archive"

[rename.batch]
codex-timeout = "90s"

[codex-bench]
codex-model = ["model-a", "model-b"]
codex-speed = ["standard", "fast"]
codex-reasoning-effort = "medium"
runs = 1
```

### Benchmark selection compatibility

Resolve **`codex-model`, `codex-speed` and `case` together**. Follow [source priority](#source-priority) and take the entire comparison from the first source that supplies any of the three. A project selection replaces the user selection. A CLI selection replaces any file selection. This prevents a model-only override from silently running against every configured speed. Supply both axes on the CLI to keep a specific speed list.

Check each file and the explicit CLI arguments independently. Reject `case` alongside either matrix key in the same source, even when a higher-priority source would replace the selection. Parse each `MODEL=SPEED` entry at the last `=` and preserve inherited speed, order and repeated pairs. Never append cases across sources. An omitted matrix axis inherits from Codex. If no source supplies a selection, both axes inherit.

For example, this alternative file selects two pairs.

```toml
[codex-bench]
case = ["Model-A=Inherit", "Model-B=FAST"]
codex-reasoning-effort = "High"
runs = 1
```

`Model-A` inherits its speed and `Model-B` requests `fast`. Both request `high` reasoning. Provider, reasoning effort, run count, session retention and display preferences resolve independently of pair selection.

| Lower-priority selection | Higher-priority input | Effective comparison |
| --- | --- | --- |
| Matrix with two speeds | `--codex-model model-c` | Only `model-c`, inherited speed |
| Ordered cases | `--codex-speed fast` | Inherited model at `fast` |
| Matrix or cases | `--case model-c=fast` | Exactly that pair |
| Matrix or cases | `--runs 1`, `--compact` or `--codex-reasoning-effort high` | Existing comparison with only the named preference changed |

For example, start with the [user matrix](#keep-helper-and-benchmark-settings-independent). A project file with `case = ["model-b=fast"]` and `compact = true` in `[codex-bench]` selects just that pair. Adding `--codex-model model-c` on the CLI replaces the pair with `model-c` at inherited speed. Both invocations keep the user's `medium` reasoning and one measured run, plus the project's compact output.

### Session retention presentation

Accept exactly `keep`, `archive` and `delete` after [normalization](#value-normalization-policy). For example, `--session-retention Keep` selects `keep` from the CLI. Reject aliases such as `remove`, `clean` and `discard`.

The [existing retention policy](../guides/codex-execution-configuration.md#retain-codex-sessions) applies to Codex threads created by the workflow after their final use. The default `keep` leaves sessions in active history. `archive` preserves their rollouts outside active history. `delete` permanently removes the sessions and their descendants. Keep existing [benchmark cleanup safeguards and failure reporting](../guides/codex-benchmark.md#manage-benchmark-sessions).

Show the effective mode and its source together on **one dedicated line** before execution. The line describes the requested policy. Actual cleanup results continue through the existing diagnostics and reports.

| Context | When to show the line |
| --- | --- |
| Interactive | Once after the user selects a Codex Helper. Show it before any separate request consent prompt, or immediately before the first request if there is no such prompt. Omit it from startup, catalog browsing and workflows without a selected helper. |
| `codex-bench` | Once on stderr immediately below the [workload summary](../../src/cli/codex-bench/progress.ts), before the first warm-up, in both detailed and compact human output. |
| Benchmark `--json` | Omit the line. Preserve transient TTY progress, existing diagnostics and the single [JSON report](../guides/codex-benchmark.md#write-a-json-report) with `run.sessionRetention`. |

For [file rename](../../src/cli/interactive/rename/file.ts) and [batch rename](../../src/cli/interactive/rename/batch.ts), wait until the user enables assistance and selects an eligible scope. Declining assistance skips the line. For [Markdown PDF authoring](../../src/cli/interactive/markdown/codex-authoring.ts), the user has already selected the helper when the request consent prompt appears, so the line stays visible even if they decline that request.

Do not repeat the line for retries, repairs, warm-ups or measured trials. Direct helper commands keep their current output.

Display the lowercase mode with `(default)`, `(user)`, `(project)`, `(explicit file)` or `(CLI)` for the source that supplied **this setting**. If the [user file](#keep-helper-and-benchmark-settings-independent) sets `session-retention = "Archive"` and the project sets only the model, Interactive shows the following line.

```text
Codex session retention: archive (user)
```

For a benchmark with two combinations, three measured runs each and `session-retention = "DELETE"` in the project file, show the following human output.

```text
2 combinations · 6 measured trials + 2 warm-ups
Codex session retention: delete (project)
```

With less space, shorten only the label.

```text
Retention: delete (project)
```

Follow the [benchmark width checks](../plans/jobs/2026-12-02-codex-benchmark-speed-reporting.md#before-and-after). Measure the complete unstyled line in [display columns](../../src/cli/text-display-width.ts) on the destination stream. Use the full label when it fits exactly or the width is unknown. Otherwise use the short label. If needed, wrap before the source and then at grapheme boundaries so both mode and source remain readable. Choose the layout when printing the line. Leave earlier output in place on resize.

Reuse the [shared Light and Dark palette](research-2026-12-04-adaptive-cli-presentation.md#shared-palette-resolution) and [per-stream color rules](../guides/cli-output-and-color.md#when-color-appears). Keep the label in the terminal foreground and the source secondary. Use the palette accent for `keep`, distinct emphasis for `archive` and stronger caution emphasis for `delete`. Preserve the wording with `--no-color`, `NO_COLOR` or redirected output.

When this ships, warn in the [execution guide](../guides/codex-execution-configuration.md#retain-codex-sessions) and [benchmark guide](../guides/codex-benchmark.md#manage-benchmark-sessions) that a file in the working directory can change the provider, increase the workload or permanently delete newly created Codex sessions. Recommend inspecting unfamiliar projects with `doctor config` for the intended command, overriding retention with `--session-retention keep` or bypassing files with `--no-config`. Keep the runtime line informational without an additional warning or confirmation.

## Doctor Configuration Inspection

The proposed `doctor config [command ...] [--json]` subcommand validates every section of each selected file. The command path selects which effective settings to explain. It defaults to Interactive. The design extends the existing [Doctor outputs](../../src/cli/actions/doctor.ts) and [Interactive menu](../../src/cli/interactive/doctor.ts).

| Entry point | Report |
| --- | --- |
| `doctor` | Selected file aliases and health, with configuration issues and actions included once in the summary |
| `doctor --details` | Runtime platform, applicable roots, discovery order, selected formats, issues and fixes alongside existing dependency evidence |
| `doctor --json` | Preserve the [current fields](../../src/cli/doctor/json.ts) and add a `configuration` object with health, source states and issues |
| `doctor config` or `doctor config interactive` | Full validation plus effective settings for a fresh Interactive session |
| `doctor config rename batch` | Full validation plus direct batch rename preferences, including global preferences |
| `doctor config codex-bench` | Full validation plus selection mode, pairs, reasoning, run count and scheduled workload |
| Interactive → Doctor → **Configuration** | Full validation of the active session's configuration snapshot and its effective Interactive settings, including explicit startup flags |

Run focused configuration inspection locally without writing files, executing the target command, checking dependencies, starting Codex or contacting providers. Accept configurable command paths and their aliases. Reject unknown targets as usage errors. Keep [`doctor --terminal-theme`](../guides/cli-output-and-color.md#inspect-a-terminal-theme) separate.

### Explain discovery and effective settings

Show the runtime platform and the applicable roots, even when a selected file is invalid. In text and JSON, omit Windows diagnostics on macOS and Linux and omit Unix home diagnostics on Windows. Report XDG availability on both. Show whether variables are available without printing their values.

Use `~`, `%USERPROFILE%`, `%APPDATA%`, the platform's XDG variable or a working-directory prefix such as `./` or `.\` for configuration paths. Display `<external>` outside known roots. Apply these aliases even with `--absolute`, including in JSON, warnings and errors. Exclude credentials, raw file contents and filesystem errors containing expanded private paths.

List selected files and their validation states separately from shadowed candidates. In automatic mode, focused inspection may check whether lower-priority files exist without parsing them. Missing optional files, shadowed files, intentional overrides and disabled discovery contribute zero issues. This Windows excerpt illustrates directory priority over format.

```text
Platform   win32
User       %USERPROFILE%\.config\cdx-chores.json       loaded
           %APPDATA%\cdx-chores\cdx-chores.toml       shadowed
Project    .\cdx-chores.jsonc                        loaded
```

Label the target and show each safe effective value by long flag name and source. In text and JSON, show canonical speeds and efforts such as `fast` and `high`, preserve identifier case and label delegated values as inherited. Leave the actual tier and model support checks to Codex. Use the same resolved `session-retention` mode and source as the [pre-execution line](#session-retention-presentation), including `keep` from the default when omitted. Interactive Doctor reports the active session's settings even if files change after startup.

Show the running package version from the [same resolver as `--version`](../../src/cli/program/version.ts) in detailed and focused reports and as `configuration.packageVersion` in JSON. Include it even when validation fails so users can check which release rejected a setting. Keep this separate from the existing Node.js version.

Use the same global flags to inspect all three modes without starting a workflow.

```sh
cdx-chores doctor config
cdx-chores --config ./alternative.toml doctor config
cdx-chores --no-config doctor config
```

Report the file mode as `automatic`, `explicit` or `disabled` in text and in `configuration.mode` in JSON. In explicit mode show only the named file and attribute its values to the explicit source. In disabled mode report that both file scopes were skipped. Neither mode probes automatic candidates, even to identify shadowed files.

For a valid benchmark target, calculate scheduled trials from the [workload rules](../../src/adapters/codex/benchmark/types.ts). Count one warm-up plus `runs` measured trials per pair occurrence, including duplicates. The two-case example schedules two warm-ups and two measured trials. A missing matrix axis contributes one inherited value.

### Diagnose a conflict once

This user file is valid TOML, but it combines two incompatible benchmark selections.

```toml
[codex-bench]
codex-model = ["model-a", "model-b"]
codex-speed = ["standard", "fast"]
case = ["model-c=fast"]
```

Normal `codex-bench` execution stops before reading a prompt or starting inference. Its short stderr diagnostic names the file, section and conflicting keys and directs the user to `cdx-chores doctor config codex-bench`. The focused report groups the three keys into one issue with one corrective action.

```text
Configuration    invalid
Target           codex-bench
User             ~/.config/cdx-chores.toml    invalid
Project          missing

CONFIG_OPTION_CONFLICT    [codex-bench]
  Line 2    codex-model
  Line 3    codex-speed
  Line 4    case

Choose one comparison. Remove case to keep the matrix, or remove
codex-model and codex-speed to keep the explicit pairs.

1 issue · 1 action
```

Report the affected scope, aliased path, section, keys and one-based locations where available. Include only keys actually involved. This example shows one entry in `configuration.issues` for `doctor config codex-bench --json`.

```json
{
  "code": "CONFIG_OPTION_CONFLICT",
  "severity": "error",
  "source": "user",
  "path": "~/.config/cdx-chores.toml",
  "section": "codex-bench",
  "keys": ["codex-model", "codex-speed", "case"],
  "lines": [2, 3, 4],
  "action": "Remove case or remove both codex-model and codex-speed."
}
```

### Separate overall health from target validity

The focused JSON report includes overall `configuration.status`, source states, `issues`, the canonical `target` and its `effective` settings with their sources. A discovery, read, structural, global or target error makes `effective` null and suppresses workload estimates. An error confined to another command leaves the target's valid settings visible. For the example above, `doctor config interactive` shows Interactive values while still reporting the benchmark conflict.

| Outcome | Behavior |
| --- | --- |
| Normal command blocked by applicable configuration error | Exit 2 with a concise stderr diagnostic before command work |
| Focused inspection with no errors, including absent optional files or disabled discovery | Exit 0 |
| Focused inspection with any configuration error, including another section | Emit the report and exit 2. With `--json`, emit exactly one JSON document on stdout. |
| General Doctor views | Preserve existing exit behavior and include configuration issues in the report |
| Interactive Doctor | Display the report and return to the menu without changing the session's exit status |

## Implementation Direction

Parse CLI arguments separately so [Commander conflicts](../../src/cli/commands/codex-bench.ts) apply only to arguments supplied together. Keep file values out of parser defaults. Resolve settings once per invocation and retain each value's source and the validation results for every section. Interactive Doctor uses this snapshot without reloading files.

Use one set of command definitions for TOML, strict JSON and JSONC. Allow comments and trailing commas in JSONC. Reject empty lists for repeatable options. Share value validators with the CLI and identify configurable options in command help. Keep parsers compatible with the Node.js runtime.

## Verification Scenarios

Use the [test ownership catalog](../references/test-suite-case-matrices.md#current-catalog) and [testing guide](../guides/testing.md) to place future checks. These are proposed checks, not execution evidence.

- Test each [user directory](#user-directory-priority) with every [filename](#filename-extension-priority), including JSON in a higher-priority directory and TOML in a lower one. Check project selection independently. Verify [source priority](#source-priority) against the effective settings and Doctor's selected and shadowed paths.
- Cover empty directories, redirected roaming data, fully qualified drive and UNC paths, invalid XDG roots and an empty valid XDG root. Check a working directory that coincides with the user directory without applying one file twice.
- Remove home and roaming variables independently, simulate an unavailable OS home and confirm project discovery still runs. Deny access to a higher-priority directory and verify that Doctor reports the error before any lower-priority file can take effect.
- Compare bare and explicit Interactive startup, environment overrides, omitted fields, explicit flags and a second invocation after a file changes. Verify equivalent versionless TOML, JSONC and JSON inputs through the packaged Node CLI. Check that Doctor's package version agrees with `--version` even for unsupported settings.
- Exercise `--config ./alternative.toml` with broken automatic candidates. Verify exclusive loading and bare TTY routing. In Interactive Doctor, confirm that an explicit `--codex-model` is attributed to the CLI while speed and timeout retain the explicit file as their source. Check relative and absolute paths, all three extensions, missing and unreadable files, repeated paths, conflicting file controls and masked external paths in Doctor.
- Compare `--no-config` with an invocation in an empty configuration environment, keeping all environment variables fixed. Verify that broken files are never probed, TTY startup still works and Doctor distinguishes disabled from missing files. Check that flag-like option values and arguments after `--` cannot trigger the bypass.
- Exercise the [flag support matrix](#flag-support-matrix) in user, project and explicit files. Verify identical acceptance of providers, all three retention modes, comparisons and run counts. Reject misplaced keys and invocation-only controls, including prompt input and disclosure. Check the built-in prompt and CLI `--prompt-file` separately.
- Check mixed-case theme values in all three file formats and both CLI forms (`--color-theme Light` and `--color-theme=Light`). Verify omission, explicit `auto` over user `light`, detected Light and Dark, Dark fallback and forced palettes. Compare Doctor's lowercase choice and source with the resulting palette. Reject unknown themes and preserve case-sensitive IDs.
- Compare mixed-case speeds and efforts on the CLI and in each file format. Cover scalars, speed lists and cases with embedded `=` in model IDs. Verify that normalization preserves identifiers, order and repeated pairs. Check Doctor's canonical values and sources. Reject unsupported aliases and `inherit` outside case speeds.
- Exercise all [timeout unit spellings](#codex-timeout-units) on the three duration flags and the shared key in each file format. Verify `1MS`, `1S`, `30S`, `10M`, `600S` and `600000MS` convert exactly. Reject `600001MS`, `1H`, `1M30S`, missing units and repeated flags. Check scoped rename overrides, the per-attempt default and Doctor's `1m` display for `60S` from an explicit file.
- Check the effort list against the installed SDK's `ModelReasoningEffort` type on dependency updates. Use [SDK](../../test/codex-benchmark/speed-wiring.codex.test.ts) and [app-server](../../test/codex-benchmark/app-server-speed-wiring.codex.test.ts) fixtures to verify tier mappings, omitted overrides and unavailable tiers. Verify the [helper default](../../test/codex-adapters/direct/execution-transport.app.test.ts) of `low` and inherited benchmark reasoning separately.
- Exercise the benchmark table without live requests. Check same-source conflicts, repeated pairs, full replacement within matrix mode, user matrix → project cases → CLI model and independent overrides. Compare Doctor's counts with generated trials. Verify helper choices never add benchmark trials or change inherited reasoning.
- Check mixed-case retention modes on the CLI and in all three file formats. Reject `remove`, `clean` and `discard`. Verify that CLI `Keep` overrides project `DELETE` and that CLI `Keep` still wins over project `keep` when only capitalization differs.
- Use synthetic sessions to compare the lowercase retention mode and source on the dedicated line with Doctor's text and JSON for all five sources, including default `keep`. Verify one line per workflow or benchmark despite retries and repeated trials.
- Check that declining optional rename assistance or browsing unrelated menus shows no line. Enable an eligible rename helper and verify the line precedes its first request. Check that Markdown PDF authoring shows it before request consent, even when consent is declined.
- Exercise exact fit, one column less, a wrapped source and unknown width with Light, Dark and plain output. Check redirected stderr separately from stdout. Verify compact and detailed benchmark placement, unchanged JSON and no permanent retention line in JSON mode.
- Run the conflict example through normal Interactive and benchmark routing. Verify that only the benchmark is blocked. Inspect both targets and check one issue, one action, matching lines, exit 2 and parseable JSON. Confirm only the affected target loses its effective values and no focused view starts dependency or Codex checks.
- Reject unknown root keys, unknown sections, unsupported options, duplicate keys and malformed values at the specified scope. Test both negative display flags and simultaneous positive and negative forms.
- Check aliases in text, JSON and errors using synthetic home names. Assert that each platform omits unrelated fields, including when foreign environment variables are present. Verify broken selected files and malformed shadowed files separately.

## Related Plans

These completed plans describe the existing command contracts. No implementation plan exists yet for unified files.

- [Codex execution configuration](../plans/plan-2026-09-05-codex-execution-configuration.md)
- [Codex request timeout contract](../plans/plan-2026-08-21-codex-request-timeout-contract.md)
- [Codex CLI benchmark](../plans/plan-2026-11-18-codex-cli-benchmark.md)
- [Adaptive CLI presentation](../plans/plan-2026-12-04-adaptive-cli-presentation.md)
- [Doctor output information hierarchy](../plans/plan-2026-08-16-doctor-output-information-hierarchy.md)

## References

[^windows]: [Microsoft known folders, FOLDERID_RoamingAppData](https://learn.microsoft.com/en-us/windows/win32/shell/knownfolderid#folderid_roamingappdata)
[^xdg]: [XDG Base Directory Specification](https://specifications.freedesktop.org/basedir/latest/)
[^node]: [Node.js process.platform](https://nodejs.org/api/process.html#processplatform)
[^paths]: [Node.js Windows and POSIX path handling](https://nodejs.org/api/path.html#windows-vs-posix)
[^home]: [Node.js OS-provided home directory](https://nodejs.org/api/os.html#osuserinfooptions)
[^cases]: [Benchmark pairs and repetition rules](../guides/codex-benchmark.md#compare-specific-pairs)
