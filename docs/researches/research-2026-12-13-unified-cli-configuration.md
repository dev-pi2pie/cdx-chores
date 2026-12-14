---
title: "Unified CLI configuration and Doctor diagnostics"
created-date: 2026-12-13
modified-date: 2026-12-14
status: completed
agent: codex
---

## Goal

Let users start `cdx-chores` with their usual Interactive preferences, override individual settings for a project and inspect where each value came from. Keep helper preferences independent of benchmark comparisons.

This design extends the [earlier Codex execution research](research-2026-08-21-codex-execution-configuration.md#codex-information-discovery). It covers [configuration precedence](#configuration-precedence), [flag support](#flag-support-matrix), [editor support](#configuration-schema-and-editor-support), [session retention](#session-retention-presentation) and [Doctor inspection](#doctor-configuration-inspection). Startup, Doctor, helpers and benchmarks share the [configuration snapshot](../../src/cli/configuration/resolution.ts). See the [configuration guide](../guides/cli-configuration.md) for setup and recovery.

## Current Behavior

The [configuration schema](../../src/cli/configuration/schema.ts) shares helper defaults through `[cli]` and supports per-key overrides in `[interactive]`. See [Phase 7.3](../plans/plan-2026-12-13-unified-cli-configuration.md#phase-73-shared-codex-helper-defaults) for the change from command-specific sections. The [editor schema](../plans/plan-2026-12-13-unified-cli-configuration.md#phase-74-configuration-schema-generation-and-editor-support) covers all three formats. The CLI accepts a nonblank root `$schema` string in JSON and JSONC and treats TOML `#:schema` directives as comments.

In a TTY, [bare startup](../../src/command.ts) opens the menu directly. The [explicit Interactive command](../../src/cli/commands/index.ts) first parses execution and timeout options. Both enter the same [Interactive session](../../src/cli/interactive/session.ts). The [path prompt](../../src/cli/prompts/path-config.ts) reads its own environment settings. A loader attached only to the explicit command would miss the primary use case.

The [option definitions](../../src/cli/options/codex-execution-option.ts) and [benchmark command](../../src/cli/commands/codex-bench.ts) already assign different meanings to the same flags.

| Setting | [Interactive and supported helpers](../guides/codex-execution-configuration.md#command-scope) | [Codex benchmark](../guides/codex-benchmark.md#run-a-comparison) |
| --- | --- | --- |
| Model and speed | One of each, omitted values inherit from Codex | Repeated values form a matrix, or repeated `--case` entries specify ordered pairs |
| Provider and reasoning effort | One of each, reasoning defaults to `low` | One of each for the invocation, reasoning inherits from Codex |
| [Timeout](../guides/codex-timeouts-retries-and-recovery.md) | Per request attempt where supported | No `--codex-timeout` option |

The [execution validators](../../src/utils/codex-execution.ts) receive canonical lowercase speed and reasoning values from the [input parsers](../../src/cli/configuration/values.ts). The accepted efforts match the `ModelReasoningEffort` type in [`@openai/codex-sdk` 0.177.4](../../bun.lock) at the time of review. Neither `--codex-reasoning-effort` nor `--codex-speed` accepts the literal `inherit`. In `--case model-a=inherit` it applies only to that case's speed.[^cases]

[CLI validation tests](../../test/codex-benchmark/benchmark-validation.app.test.ts) check that `--case` conflicts with either matrix flag before Codex starts. [Simulated trials](../../test/codex-benchmark/benchmark-configuration.app.test.ts) verify ordered duplicates and overrides across sources.

The [theme parser](../../src/cli/palette.ts) and [Codex option handlers](../../src/cli/options/codex-execution-option.ts) accept mixed capitalization according to the [normalization policy](#value-normalization-policy).

The [duration parser](../../src/utils/codex-timeout.ts) accepts mixed-case units under the [revised timeout rules](#codex-timeout-units).

## Settled Decisions

### Use public flags as the vocabulary

Configuration files are **versionless**. Use only `[cli]`, `[interactive]` and `[codex-bench]`. Each section is optional. JSON and JSONC also allow [editor metadata](#editor-associations) at the root. The running `cdx-chores` package determines which sections, keys, values and combinations it accepts. Treat a top-level `version` key like any other unknown root key.

Use the command's long flag name without the leading `--`. Preserve the flag's command scope, accepted values and repetition rules. For example, `codex-model` takes one ID in Interactive and an ordered list in the benchmark. Sharing file preferences does not add global flags. For example, pass `--codex-speed` after `interactive` or a supported direct command.

The [environment controls](../guides/environment-variables.md) operate independently of [preference precedence](#source-priority). `XDG_CONFIG_HOME` selects discovery roots, `NO_COLOR` suppresses styling and the Ghostty launch hint can inform automatic palette detection. None supplies a `color-theme` preference. Preserve path prompt controls, executable selection, Codex authentication and `CODEX_HOME`.

### Configuration precedence

**Priority 1 is highest.** Select the files first, then resolve each preference. `--config` selects a file. A preference flag such as `--codex-model` overrides the corresponding setting for this invocation.

#### Select or bypass files for one invocation

| File mode | Interactive example | Files consulted |
| --- | --- | --- |
| Automatic | `cdx-chores` or `cdx-chores interactive` | At most one user file and one project file |
| Explicit | `cdx-chores --config ./alternative.toml` | Only the named file |
| Disabled | `cdx-chores --no-config` | No `cdx-chores` configuration files |

Both global flags skip automatic discovery. Reject using them together or repeating `--config`. Treat flag-like option values and arguments after `--` as data. Display flags such as `--no-color` and `--absolute` leave the file mode unchanged. The process environment and Codex's own configuration remain in effect.

An explicit file may have any basename with a [supported extension](#filename-extension-priority). Accept absolute paths and resolve relative paths from the invocation's working directory. On Windows, reject a drive-relative path such as `C:settings.toml` when the invocation directory is on another drive. Require a fully qualified path in that case. Report a missing, unreadable or unsupported file without falling back to automatic discovery. Apply the same [validation rules](#validation-scope) in automatic and explicit modes.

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

Check the same filenames independently in the invocation's working directory (`$PWD`) for the project file. Never search ancestors or subdirectories. An XDG override affects only user discovery.

#### Overlapping selections

Determine the format from each selected filename, even when it links to a target with a different name. Check regular-file status and compare identities on the open handles used for [bounded reads](#loading-and-diagnostics). This covers identical paths, symbolic links and hard links.

On POSIX systems, preserve directory traversal in explicit paths and automatic discovery roots. Let the filesystem follow symlinks before processing `..`. For display, mask explicit paths containing a `..` component as `<external>` and exclude roots containing `..` from alias matching. Normalizing either path for comparison could identify a different file.

| User and project selections | Result |
| --- | --- |
| Different files | Validate each independently and apply [source priority](#source-priority). |
| Same file, same format | Read, parse and validate once. Attribute its settings and issues to the project. Doctor shows both selections and counts each issue once. |
| Same file, different formats | Report one file-wide error with both aliased paths and formats. Skip parsing the target and suggest using matching extensions or separate files. |

#### Source priority

For each [configurable preference](#flag-support-matrix), read the selected mode's column from top to bottom. Use the first source that supplies a value.

| Priority | Automatic | Explicit (`--config <path>`) | Disabled (`--no-config`) |
| ---: | --- | --- | --- |
| 1 | Explicit CLI options | Explicit CLI options | Explicit CLI options |
| 2 | Project file | Named file | Built-in defaults |
| 3 | User file | Built-in defaults | — |
| 4 | Built-in defaults | — | — |

**Only explicitly supplied preference flags have priority 1.** Settings loaded through `--config <path>` have priority 2. Parser defaults never override file settings. An omitted key preserves the lower-priority value. An explicit `false` overrides `true`. [Benchmark selection](#benchmark-selection-compatibility) treats the model and speed comparison as one choice.

**File priority comes before section priority.** Within each selected file, look up each key in the order below. Continue to the next file only when no applicable section supplies it. Apply defaults or Codex inheritance last.

| Preference | First section in each file | Fallback in the same file |
| --- | --- | --- |
| Color theme for any command | `[cli]` | — |
| Interactive helper setting | `[interactive]` | `[cli]` |
| Direct helper setting | `[cli]` | — |
| Benchmark execution or display setting | `[codex-bench]` | — |

**Automatic mode.** A user sets `codex-speed = "fast"` in `[interactive]` and `codex-timeout = "60s"` in `[cli]`. A project sets only `codex-speed = "standard"` in `[cli]`. Both Interactive and direct helpers use `standard` and `60s`. Adding `codex-speed = "fast"` to the project's `[interactive]` changes only the menu session.

**Explicit mode.** Suppose `alternative.toml` contains these settings.

```toml
[cli]
codex-model = "model-a"
codex-speed = "standard"
codex-timeout = "60S"

[interactive]
codex-speed = "fast"
```

```sh
cdx-chores --config ./alternative.toml interactive --codex-model model-c
```

| Preference | Effective value | Winning source |
| --- | --- | --- |
| `codex-model` | `model-c` | CLI flag |
| `codex-speed` | `fast` | Explicit file `[interactive]` |
| `codex-timeout` | `1m` | Explicit file `[cli]` |

The flag overrides only the model. Doctor [formats the 60-second duration](#codex-timeout-units) as `1m`. Neither automatic file participates and the named file stays unchanged.

#### Unavailable roots and inspection errors

Accept absolute Unix roots and fully qualified Windows drive or UNC roots.[^paths] Without a valid XDG override, use `HOME` on Unix or `USERPROFILE` on Windows. If the variable is missing, empty or unusable, try the operating system's home directory through Node.[^home] If that lookup also fails, omit home-based candidates. Never resolve an unavailable root relative to the working directory.

On Windows, use a valid `APPDATA` even if the profile is unavailable. If `APPDATA` is missing, empty or unusable, try `AppData\Roaming` under the resolved profile. Doctor Details and JSON identify whether a root came from an environment variable, the operating system or the conventional roaming path. If no user root is available, report that state and continue project discovery.

Continue past absent files and directories. If a permission or I/O error prevents checking a higher-priority candidate, stop that search and fail normal execution. Doctor reports the affected scope, aliased path and error. Once a file is selected, errors checking shadowed candidates cannot change that selection.

The CLI loader accepts regular files, including links to regular files. A dangling link at a candidate filename counts as a selection with an unavailable target. Reject it, a directory, a pipe or any other non-regular target promptly without waiting for input or falling back to another candidate. Apply the same rule to explicit paths.

### Flag support matrix

**User, project and explicit files support the same preferences.** A dash means the section rejects the key. Use arrays for lists, even with one entry. The final column summarizes the [value normalization policy](#value-normalization-policy).

| CLI option | `[cli]` | `[interactive]` | `[codex-bench]` | Case sensitivity |
| --- | --- | --- | --- | --- |
| `--color-theme` | `auto`, `light` or `dark` | — | — | [Insensitive](#color-theme-resolution) |
| `--codex-model` | Model ID | Model ID | List of model IDs | Sensitive |
| `--codex-speed` | One speed | One speed | List of speeds | [Insensitive](#codex-speed-and-reasoning-effort) |
| `--codex-provider` | Provider ID | Provider ID | Provider ID | Sensitive |
| `--codex-reasoning-effort` | One effort | One effort | One effort | [Insensitive](#codex-speed-and-reasoning-effort) |
| `--codex-timeout` | Duration | Duration | — | [Insensitive (units)](#codex-timeout-units) |
| `--session-retention` | One mode | One mode | One mode | [Insensitive](#session-retention-presentation) |
| `--case` | — | — | Ordered list of `MODEL=SPEED` pairs | `MODEL` sensitive, `SPEED` insensitive (including `inherit`) |
| `--runs` | — | — | Positive integer per pair occurrence | N/A |
| `--compact` | — | — | Boolean | N/A |
| `--show-token-usage` | — | — | Boolean | N/A |

**Benchmark conflict.** Reject `--case` with either `--codex-model` or `--codex-speed` on the same command line. In a file this conflict applies only within `[codex-bench]`. A scalar model or speed in `[cli]` or `[interactive]` can coexist with benchmark cases. Across sources, the [higher-priority selection replaces the entire comparison](#benchmark-selection-compatibility).

#### Invocation-only options

Keep options outside the matrix on the CLI, including these controls.

| Scope | CLI-only controls | Reason |
| --- | --- | --- |
| Startup | `--config` and `--no-config` | Select files before reading preferences. |
| Global output and inspection | `--absolute` (`--abs`), `--no-color`, `--help`, `--version`, Doctor's `--details` and `--terminal-theme` | Choose how to display or inspect this invocation. |
| Benchmark prompt | `--prompt-file`, `--show-prompt` | Keep prompt input and disclosure explicit. The [built-in sample](../guides/codex-benchmark.md#set-the-workload) stays fixed. |
| Machine output | `--json` | Request machine-readable output explicitly. Benchmark JSON still takes priority over `compact`. |
| Workflow actions | Inputs, outputs, approvals, write and cleanup options, helper activation such as `--codex` or `--codex-assist` | Choose the work to perform on each invocation. |
| Rename analyzers | [Analyzer-specific timeouts, retries and batch sizes](../../src/cli/commands/rename/codex-options.ts) | Keep these controls local to the rename invocation. |

Use the positive boolean key in files. The `--no-compact` and `--no-show-token-usage` flags turn off the corresponding benchmark preferences for one invocation. Reject simultaneous positive and negative forms of the same flag. An omitted flag leaves the configured value intact.

### Value normalization policy

Normalize and validate only the values supplied by each CLI or file source. Preserve omissions until [precedence](#source-priority) is resolved, then apply built-in defaults or delegate to Codex. For example, a project that specifies only an Interactive model keeps the user's reasoning effort and session retention. Keep flag names, section names and configuration keys case-sensitive.

- **Predefined choices.** Accept any capitalization of the supported theme, speed, reasoning effort and session retention values. Convert them to lowercase before validation. Reject unknown values and aliases.
- **Identifiers and paths.** Preserve the case of model IDs, provider IDs and file paths.
- **Structured values.** In `MODEL=SPEED`, normalize only the speed, including `inherit`. For [Codex timeouts](#codex-timeout-units), accept mixed-case units and convert the duration to milliseconds. File booleans and run counts must be native booleans and integers.

Normalize these choices at the CLI and file input boundaries. Pass canonical lowercase values to existing execution code and Doctor's text and JSON reports. Preserve the winning source even when two inputs differ only in capitalization. Leave the original files unchanged.

### Color theme resolution

Resolve the choice by [source priority](#source-priority) before selecting the [invocation palette](research-2026-12-04-adaptive-cli-presentation.md#shared-palette-resolution). An omitted key leaves lower-priority choices in effect. An explicit `auto` overrides them. If no source specifies a choice, use `auto`.

| Effective choice | Palette selection |
| --- | --- |
| `auto` | Use available terminal evidence. Fall back to Dark if no source reports a usable theme. |
| `light` | Use Light directly and skip automatic detection for styling. |
| `dark` | Use Dark directly and skip automatic detection for styling. |

For example, a user file with `color-theme = "Light"` selects Light even in a dark terminal. A project file with `color-theme = "AUTO"` restores detection. If detection fails, the palette is Dark. Passing `--color-theme LiGhT` selects Light for that invocation. [Color suppression](../guides/cli-output-and-color.md#when-color-appears) still applies independently to each stream.

In this example, `doctor config` reports `auto` from the project when the CLI override is absent. [`doctor --terminal-theme`](../guides/cli-output-and-color.md#inspect-a-terminal-theme) separately explains the terminal evidence and resulting palette, such as `Dark (fallback)`.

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

The [original timeout research](research-2026-07-05-codex-timeout-configuration.md#shared-base-timeout-contract) required an explicit unit. The [implementation plan](../plans/plan-2026-08-21-codex-request-timeout-contract.md#unit-ambiguity) explains why a bare number could be ambiguous for users accustomed to the legacy millisecond flags. Its [duration grammar](../plans/plan-2026-08-21-codex-request-timeout-contract.md#duration-grammar) also rejected uppercase units. The CLI now accepts either case for duration units and still requires an explicit unit.

Accept one positive integer immediately followed by one of the following units. Both `m` and `M` mean minutes. Hours are unsupported.

| Unit | Accepted spellings | Example | Milliseconds |
| --- | --- | --- | ---: |
| Milliseconds | `ms`, `mS`, `Ms`, `MS` | `250Ms` | 250 |
| Seconds | `s`, `S` | `60S` | 60,000 |
| Minutes | `m`, `M` | `2M` | 120,000 |

Apply the rule to `--codex-timeout` and its file key `codex-timeout`, plus the CLI-only rename flags `--codex-images-timeout` and `--codex-docs-timeout`. Preserve [analyzer-specific precedence](../guides/codex-timeouts-retries-and-recovery.md#rename-shared-and-scoped-timeouts) and the [legacy numeric millisecond options](../guides/codex-timeouts-retries-and-recovery.md#legacy-rename-millisecond-options). The independent benchmark deadlines and [video frame interval syntax](../guides/video-frames-usage.md#selection-and-sampling) stay unchanged.

Keep the [existing limits](../../src/utils/codex-timeout.ts) of `1ms` through `10m` (600,000 milliseconds), inclusive, with a `30s` default **per request attempt**. Preserve the [shared parser's](../../src/cli/options/codex-timeout.ts) integer syntax, overflow checks and rejection of repeated flags. Continue rejecting bare numbers, zero, negatives, decimals, whitespace, compound durations and unknown units.

Lowercase the unit before validation and multiplier selection so `1S` converts to 1,000 milliseconds and `1MS` to one millisecond. Pass the resulting integer to existing consumers. In text and JSON, Doctor uses [`formatCodexTimeoutDuration`](../../src/utils/codex-timeout.ts) to show the largest exact unit in lowercase, preserving the winning source.

The [duration syntax guide](../guides/codex-timeouts-retries-and-recovery.md#duration-syntax) and [parser tests](../../test/cli-foundations/options/codex-timeout.unit.test.ts) now cover mixed-case units, including `30S` for 30,000 milliseconds.

### Validation scope

Validate each successfully parsed document independently before applying overrides. A [parse failure](research-2026-12-13-internal-structured-data-parsing.md#internal-api) returns only the first fatal diagnostic and no partial document. Continue inspecting other selected files. Automatic discovery may find no files. Once a file is selected, a read, parsing or validation failure never triggers fallback to another file.

Explicit CLI arguments cannot repair errors in a selected file. Check [combined workload counts](#benchmark-workload-counts) only after resolving overrides across valid inputs.

| Failure | Normal execution | Doctor inspection |
| --- | --- | --- |
| Discovery or read failure, conflicting formats for one target, byte overflow, decoding or syntax error, duplicate or incompatible definition, parser limit exceeded | Block every command using configuration | Report the failure and continue inspecting other readable sources |
| Non-object root, unknown root key, invalid root [editor metadata](#editor-associations) or unknown section path | Block every command using configuration | Report the file-wide issue and retain findings from other readable sources |
| Malformed `[cli]`, unknown key in it or invalid `color-theme` | Block every command using configuration | Mark `cli` invalid and suppress all effective settings |
| Invalid value or type for a known helper key in `[cli]` | Block both Interactive entry points and supported direct helper commands and aliases | Report one helper issue per invalid setting. Retain the valid global theme and independent benchmark settings. |
| Malformed `[interactive]` or `[codex-bench]`, unknown key within it, invalid value or conflicting options | Block only Interactive or only the benchmark, respectively | Mark that section invalid and keep unrelated settings visible |

Require an object for each section in JSON and JSONC or a table in TOML. Empty sections are valid. Arrays, scalars and JSON null are invalid section shapes. Check parser kinds before inspecting contents. A float or date in `codex-bench.runs` invalidates only that section. Apply the same own-key checks to literal names such as `__proto__` and `constructor`.

A shared helper error applies by command, even before assistance is selected or when an override supplies a valid value. For example, invalid `[cli]` speed blocks `rename batch` and `batch-rename`. It leaves `rename cleanup`, video commands and `codex-bench` usable. An invalid `[interactive]` speed leaves direct helpers usable.

Help, version, standalone Doctor and `--no-config` remain available for recovery.

### Keep helper and benchmark settings independent

Only `color-theme` in `[cli]` is global. The six other keys supply defaults for [supported helper commands](../guides/codex-execution-configuration.md#command-scope) and Interactive. Apply only options the command exposes. Keep helper activation, request consent and analyzer-specific overrides intact.

For example, direct `data query codex` accepts shared settings. Direct `data query --codex-suggest-headers` and the header and shape suggestions in `data extract` use Codex without exposing those options. They ignore shared helper preferences and remain usable after helper-only validation errors. Leave `codex-info` focused on Codex's own configuration.

Bare startup and explicit `interactive` resolve the same helper preferences once. Selecting Rename, Data or Markdown in the menu keeps those session settings. Direct invocations and aliases skip `[interactive]`. Benchmarks take all execution preferences, including provider, reasoning and retention, from their own flags and `[codex-bench]` under [source priority](#source-priority).

```toml
[cli]
color-theme = "auto"
codex-model = "model-a"
codex-speed = "standard"
codex-timeout = "60s"
session-retention = "keep"

[interactive]
codex-speed = "fast"
session-retention = "Archive"

[codex-bench]
codex-model = ["model-a", "model-b"]
codex-speed = ["standard", "fast"]
codex-reasoning-effort = "medium"
runs = 1
```

With this user file alone, direct helpers use `standard` and keep sessions. Interactive uses `fast` and archives sessions. Both use `model-a` and a one-minute timeout. Running `cdx-chores interactive --codex-speed standard` changes only speed for that session. The benchmark runs its own matrix and defaults to `keep`.

**Migrating earlier files.** Remove `[rename.file]`, `[rename.batch]`, `[data.query.codex]`, `[data.stack]`, `[md.pdf-profile.codex]`, `[md.pdf-template.codex]` and `[md.pdf-project.codex]`, including their parent objects in JSON and JSONC. Treat former roots as unknown sections with a file-wide error. Doctor should suggest moving only intentionally shared choices to `[cli]`. Keep command-specific choices on the command line. Never promote them automatically, especially provider or deletion settings.

### Benchmark selection compatibility

For benchmark flags and `[codex-bench]` only, resolve **`codex-model`, `codex-speed` and `case` together**. Follow [source priority](#source-priority) and take the entire comparison from the first source that supplies any of the three. A project selection replaces the user selection. A CLI selection replaces any file selection. This prevents a model-only override from silently running against every configured speed. Supply both axes on the CLI to keep a specific speed list.

Reject `case` alongside either matrix key within one `[codex-bench]` section or on one command line, even if a higher-priority source replaces that selection. Preserve case order, repeated pairs and inherited speeds. Never append cases across sources. Each missing matrix axis inherits from Codex.

This alternative file selects two pairs.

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

### Benchmark workload counts

The [run-count parser](../../src/cli/commands/codex-bench.ts) checks each CLI count. Doctor, execution and the [progress display](../../src/cli/codex-bench/progress.ts) share the [checked workload calculation](../../src/cli/configuration/workload.ts), including for JSON output.

Validate individual inputs in each source. For `runs`, require a positive safe integer. Files must use a [native integer token](research-2026-12-13-internal-structured-data-parsing.md#strict-integer-tokens). The CLI continues to accept decimal digits only. After resolving the comparison and run count (default 3), calculate the following counts from the [workload rules](../../src/adapters/codex/benchmark/types.ts) without generating pairs or trials.

| Count | Calculation |
| --- | --- |
| Pair occurrences | Number of explicit cases, or model count × speed count. Each omitted axis counts as one inherited value. Include duplicates. |
| Warm-ups | One per pair occurrence |
| Measured trials | Pair occurrences × `runs` |
| Total trials | Warm-ups + measured trials |

Check every product and sum for a positive safe integer before using it. The largest permitted total is `Number.MAX_SAFE_INTEGER`. There is no additional workload cap. Even one pair with that many measured runs would exceed the limit once its warm-up is included.

An unsafe total or intermediate count invalidates only the effective benchmark workload. Stop benchmark execution with exit 2 before reading prompts, expanding the matrix or starting Codex. Identify the contributing settings and sources and suggest reducing the comparison or `runs`. Doctor marks `codex-bench` invalid and omits the estimate while retaining unrelated sections. A smaller CLI override can resolve an unsafe combination of individually valid inputs. It cannot repair a malformed file value.

### Session retention presentation

Accept exactly `keep`, `archive` and `delete` after [normalization](#value-normalization-policy). For example, `--session-retention Keep` selects `keep` from the CLI. Reject aliases such as `remove`, `clean` and `discard`.

The [existing retention policy](../guides/codex-execution-configuration.md#retain-codex-sessions) applies after the workflow finishes using each Codex thread it created. The default `keep` leaves sessions in active history. `archive` preserves their rollouts outside active history. `delete` permanently removes the sessions and their descendants. Preserve [benchmark cleanup safeguards and failure reporting](../guides/codex-benchmark.md#manage-benchmark-sessions).

Show the effective mode and source on **one dedicated line** before execution. Report cleanup outcomes separately through the existing diagnostics and reports.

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

When this ships, warn in the [execution guide](../guides/codex-execution-configuration.md#retain-codex-sessions) and [benchmark guide](../guides/codex-benchmark.md#manage-benchmark-sessions) that a file in the working directory can change the provider, increase the workload or permanently delete newly created Codex sessions. Recommend inspecting unfamiliar projects with `doctor config`, overriding retention with `--session-retention keep` or bypassing files with `--no-config`. Keep the runtime line informational without an additional warning or confirmation.

## Configuration schema and editor support

Ship one self-contained `dist/schemas/cdx-chores.schema.json` with each package. Use [JSON Schema Draft 4](https://json-schema.org/draft-04/draft-fge-json-schema-validation-00) across JSON, JSONC and [TOML tooling such as Taplo](https://taplo.tamasfe.dev/configuration/developing-schemas.html). Editors can use the schema to suggest keys and values, explain scope and flag mistakes. The installed CLI remains authoritative for validation and execution.

### Editor associations

For a project file beside `node_modules`, JSON and JSONC can point to the locally installed package. Editors that support filename associations can also select the schema without changing the configuration file.

```json
{
  "$schema": "./node_modules/cdx-chores/dist/schemas/cdx-chores.schema.json",
  "cli": { "codex-speed": "standard" },
  "interactive": { "codex-speed": "fast" }
}
```

Accept an optional, case-sensitive root `$schema` in JSON and JSONC only. Require a string containing at least one non-whitespace character. Do not resolve, open or fetch the reference. Discard it before preference resolution. A missing target has no effect on execution or Doctor. Report invalid metadata once at its source location without echoing its value. Duplicate keys still fail parsing and nested `$schema` keys follow the usual unknown-option rules.

For TOML, put a [Taplo directive](https://taplo.tamasfe.dev/configuration/directives.html) at the top of the file. Taplo resolves relative paths from that file.

```toml
#:schema ./node_modules/cdx-chores/dist/schemas/cdx-chores.schema.json

[cli]
codex-speed = "standard"

[interactive]
codex-speed = "fast"
```

The [TOML reader](../../src/structured-data/toml/trivia.ts) treats the directive as a comment. Preserve the original text and line numbers. A quoted TOML root key `"$schema"` remains unknown. The shared editor schema describes parsed objects and cannot distinguish this TOML key from JSON metadata.

Use a local schema for offline editing. For user files outside a project, editors can also use a [version-pinned jsDelivr URL](https://www.jsdelivr.com/) such as `https://cdn.jsdelivr.net/npm/cdx-chores@<version>/dist/schemas/cdx-chores.schema.json`. Substitute the exact public npm release containing the artifact that matches the installed CLI. Only the editor may download it. The package version identifies the release. Configuration files still have no `version` field.

### Editor validation boundaries

| Area | Schema guidance |
| --- | --- |
| Structure | Allow the three optional sections in the [flag matrix](#flag-support-matrix) and the metadata below. Reject additional properties at the root and within each section. |
| Editor metadata | Allow an optional root `$schema` string containing at least one non-whitespace character (`pattern` of `\S`). Accept relative paths without requiring an absolute URI. |
| Choices | Suggest lowercase choices and accept [mixed case](#value-normalization-policy). Require strings and use `anyOf` with a lowercase `enum` for suggestions and an anchored pattern with letter pairs like `[fF]` for mixed case. Accept `FAST` and `Archive` in their respective fields. Preserve identifier case. |
| Timeouts and counts | Check positive duration syntax with mixed-case `ms`, `s` and `m`. Describe the ten-minute limit. Bound integer `runs` from 1 through `Number.MAX_SAFE_INTEGER`. |
| Benchmarks | Require nonempty arrays for lists, allow repeated pairs and reject `case` with either comparison axis inside `[codex-bench]`. Keep shared scalar settings independent. |

The CLI checks exact [integer tokens](research-2026-12-13-internal-structured-data-parsing.md#strict-integer-tokens), duration bounds, duplicate definitions, precedence and combined workload limits. A schema for one parsed document cannot establish the final settings across files and flags. Use [Doctor](#doctor-configuration-inspection) to inspect them. Editor annotations must never supply runtime defaults.

### Standalone schema verification

Use the [existing test tools](../guides/testing.md#verification-tools) to compare the generated constraints with CLI behavior. These checks cover the supported settings in representative files. Formal validation against the Draft 4 meta-schema and editor autocomplete are outside scope.

- **Generated schema** — Parse the artifact with `JSON.parse`. Check the declared dialect, object and property types, allowed keys, lowercase choices, patterns, list and run bounds and the benchmark conflict rules in the [generator test](../../test/cli-foundations/configuration/editor-schema.app.test.ts).
- **JSON and JSONC** — Parse small examples with the [internal parser](../../src/structured-data/index.ts) and check preferences and errors with [CLI validation](../../src/cli/configuration/validation.ts). Compare representative results with the corresponding generated constraints. Include relative `$schema` paths, blank and non-string metadata, mixed-case choices, empty lists, unknown keys and conflicting benchmark selections. Keep token, timeout and combined workload checks with the CLI.
- **TOML** — Run [standalone Taplo](https://taplo.tamasfe.dev/cli/usage/validation.html) manually outside managed suites and CI with a minimal environment, a temporary home and cache, and no schema catalogs. Omit inherited `TAPLO_CONFIG` and `TAPLO_EXTRA_CA_CERTS`. Run `taplo check --no-auto-config --schema <local-file-URI> <file>` on a file without a directive. Then run `taplo check --no-auto-config <file>` with only a relative `#:schema` header. Run from outside the fixture directory to check document-relative lookup.

For both Taplo routes, accept `codex-speed = "FAST"` under `[cli]` and require a schema error on the same key with `"unsupported"`. A successful syntax check alone cannot demonstrate that Taplo loaded the schema.

Use the directive alone for the remaining TOML cases. Accept `session-retention = "Archive"`, `codex-timeout = "60S"` and a scalar `codex-model` under `[cli]` alongside `case` in `[codex-bench]`. Separately reject an unknown key and a benchmark section combining `case` with a model list. Record tool versions and outcomes separately from the CLI's own metadata and offline checks.

## Doctor Configuration Inspection

`doctor config` reports file failures, validates every section of successfully parsed files and explains the effective settings in one report. It accepts no positional arguments. Its only local options are `--json` and `--help`. The design extends the existing [Doctor outputs](../../src/cli/actions/doctor.ts) and [Interactive menu](../../src/cli/interactive/doctor.ts).

| Entry point | Report |
| --- | --- |
| `doctor` | Compact configuration health and selected file aliases, with issues and actions counted once in the overall summary |
| `doctor --details` | Runtime platform, applicable roots, discovery order, selected formats, issues and fixes alongside existing dependency evidence |
| `doctor --json` | Preserve the [current fields](../../src/cli/doctor/json.ts) and add a `configuration` object with health, source states and issues |
| `doctor config` | Configuration-wide report with discovery, effective settings by section, issue count and corrective actions |
| `doctor config --json` | Preserve all discovery evidence, effective settings and issues in one unstyled JSON document on stdout |
| `doctor config --help` | Show usage without discovering or validating files, even when configuration is broken |
| Interactive → Doctor → **Configuration** | Print the dedicated report from the startup snapshot, including explicit Interactive options, then end the session |

Keep global options such as `--config` and `--no-config` before `doctor`. Place report options after `config`. Reject `doctor --json config` and keep `doctor --json` as the general report. Reject command names, aliases, workflow flags and parent-only options such as `--details` or `--terminal-theme` on either side of `config` as usage errors. Keep [terminal theme inspection](../guides/cli-output-and-color.md#inspect-a-terminal-theme) separate. Inspection runs locally without simulating an invocation, executing workflows, writing files, checking dependencies, starting Codex or contacting providers.

### Present configuration as a final result

[Phase 7.2](../plans/plan-2026-12-13-unified-cli-configuration.md#phase-72-doctor-configuration-presentation-and-interactive-behavior) replaces the original return to the menu. Like Summary, Interactive Configuration ends with the report. Reopening the picker immediately pushes the result up the screen and suggests another selection is required. Render once from the original startup snapshot, including Interactive flags, even if a file has changed. Leave the session exit status unchanged. Standalone `doctor config` inspects a fresh invocation and keeps its own exit codes.

Use the same human layout for both entry points. Start with the command title and the issue and action counts, followed by configuration metadata, files, settings and any issues with their corrective actions. Show counts once. A healthy automatic search without files can look like this.

```text
cdx-chores doctor config

0 issues · 0 actions

Configuration
  Version     0.2.3-canary.4
  Platform    darwin
  Discovery   automatic
  Files       none

[cli]
  color-theme             auto (default)
  codex-model             inherited
  codex-provider          inherited
  codex-speed             inherited
  codex-reasoning-effort  low (default)
  codex-timeout           30s (default)
  session-retention       keep (default)

[interactive]
  Uses [cli] helper settings
```

Follow [Doctor Summary](../../src/cli/doctor/render.ts) and the [terminal color guide](../guides/cli-output-and-color.md#diagnostic-presentation). Prepare the stdout palette for standalone text so `auto` uses available theme evidence. Reuse the session palette in Interactive. Skip theme detection for JSON. Use bold headings, plain setting names, readable values and subdued source labels and inherited values. Use the existing Light and Dark diagnostic styles for failures. Keep status words meaningful without color. Respect stdout styling, `--no-color` and `NO_COLOR`. Redirected output and JSON stay unstyled. Wrap long paths, values and sources at the available display width without losing information. Use a stable plain layout when the width is unknown.

### Explain discovery and effective settings

General Doctor Summary shows configuration health and selected file aliases. Use `Configuration: healthy · no config files` only after both automatic searches finish without a selection. If a scope is unavailable or a search fails, identify that scope in both Summary and the dedicated report, even when another scope succeeds. Count each issue and action once across all checks. General Doctor retains its dependency checks.

The dedicated report shows file discovery separately from the source of each setting. A loaded file can supply no winning values. Keep the following distinctions in human output.

| Situation | Presentation |
| --- | --- |
| Both automatic searches complete without a selection | Show `Files  none` in the dedicated report. Omit missing optional scopes and routine environment availability. |
| One or more files parsed | Under `Loaded files`, show the scope and aliased path of each file. If both scopes select the same file, identify the shared selection and attribute its preferences to the project. |
| Valid XDG override in automatic mode | Identify the active `XDG_CONFIG_HOME` root by its platform alias even when it yields no file. |
| No usable user root | Show `User discovery unavailable` and the project result. The unavailable root alone adds no issue. |
| Shadowed candidate or overridden preference | Identify shadowed paths separately in the dedicated report. Keep ordinary overrides out of the issue list. |
| Explicit file | Show only the named file. Treat a missing explicit file as a failure. |
| Disabled discovery | Show `Discovery  disabled` and `Files  skipped`. Use `Configuration: healthy · discovery disabled` in a healthy Summary. |
| Discovery, read or parse failure | Identify the affected scope, alias and failure separately from loaded files. Include the corrective action. |
| Parsed file with validation errors | Keep the file under `Loaded files` with a `validation errors` label. Mark affected sections according to [validation scope](#validation-scope) and show settings for every section that remains valid. |

Keep full root availability, origin, search order, formats, selection and validation evidence in `doctor --details` and both JSON reports. Report XDG availability on both platforms there. Show only applicable platform roots, including on failures. Omit Windows diagnostics on macOS and Linux and Unix home diagnostics on Windows. Never print raw environment values.

Use `~`, `%USERPROFILE%`, `%APPDATA%`, the platform's XDG variable or a working-directory prefix such as `./` or `.\` for configuration paths. Display `<external>` outside known roots. Apply these aliases even with `--absolute`, including in JSON, warnings and errors. Exclude credentials, raw file contents and filesystem errors containing expanded private paths.

Escape terminal controls in file-derived keys, identifiers and aliased paths. Use [`safeTerminalText`](../../src/cli/terminal-text.ts) for human output and [`serializeCliJson`](../../src/cli/json.ts) for JSON so parsed values retain their original spelling.

In automatic mode, `doctor config` may check for lower-priority files without parsing them. Missing optional files, shadowed files, intentional overrides and disabled discovery contribute zero issues. This Windows excerpt illustrates user root priority over format.

```text
Loaded files
  User       %USERPROFILE%\.config\cdx-chores.json
  Project    .\cdx-chores.jsonc

Shadowed files
  User       %APPDATA%\cdx-chores\cdx-chores.toml
```

Show the running package version from the [same resolver as `--version`](../../src/cli/program/version.ts) in `doctor --details` and `doctor config` and as `configuration.packageVersion` in JSON. Include it even when validation fails so users can check which release rejected a setting. Keep this separate from the existing Node.js version.

Use the same global flags to inspect all three modes without starting a workflow.

```sh
cdx-chores doctor config
cdx-chores --config ./alternative.toml doctor config
cdx-chores --no-config doctor config
```

Report the file mode as `automatic`, `explicit` or `disabled` in text and in `configuration.mode` in JSON. In explicit mode show only the named file and attribute its values to the explicit source. In disabled mode report that both file scopes were skipped. Neither mode probes automatic candidates, even to identify shadowed files.

### Report settings by section

Always include `[cli]` and `[interactive]`. Include `[codex-bench]` when present in a successfully parsed file, even if empty or invalid. Remove direct command sections from both reports. Omit routine `valid` labels in text. Mark `invalid` and `blocked` sections explicitly and follow the [rules for effective settings](#separate-overall-health-from-section-validity).

Show the theme and direct helper defaults under `[cli]` in the [order above](#present-configuration-as-a-final-result). Use the short Interactive line only when both sections are valid and each helper key has the same `value`, `source` and `sourceSection` in both. Otherwise show all six resolved Interactive preferences when valid. For example, if the only file sets `fast` in `[cli]` and `FAST` in `[interactive]`, show `fast` from `[interactive]` even though the normalized values match. Reserve `inherited` for values delegated to Codex. Leave model and tier availability checks to Codex.

For each file value, name the file scope and supplying section. Use `(CLI flag)` for a real argument. With the [example user file](#keep-helper-and-benchmark-settings-independent), the Interactive report includes the following entries.

```text
[interactive]
  codex-model             model-a (user [cli])
  codex-provider          inherited
  codex-speed             fast (user [interactive])
  codex-reasoning-effort  low (default)
  codex-timeout           1m (user [cli])
  session-retention       archive (user [interactive])
```

In `doctor config --json`, always include the full effective map for each valid section. Keep `source` as `user`, `project`, `explicit`, `cli`, `default` or `inherited`. Add `sourceSection` only for file values, using the section name without brackets. For example, the Interactive model above is `{"value":"model-a","source":"user","sourceSection":"cli"}`. An explicit flag has `source: "cli"` and no file section. Keep the shorter [runtime retention labels](#session-retention-presentation) unchanged.

For a valid benchmark section, group comparison settings before run and display preferences. Show selection mode, pairs, reasoning effort, run count and [scheduled workload](#benchmark-workload-counts). Describe a matrix by its two axes without expanding the product. The [two-case example](#benchmark-selection-compatibility) schedules two warm-ups and two measured trials.

### Diagnose a conflict once

This user file is valid TOML, but it combines two incompatible benchmark selections.

```toml
[codex-bench]
codex-model = ["model-a", "model-b"]
codex-speed = ["standard", "fast"]
case = ["model-c=fast"]
```

Normal `codex-bench` execution stops before reading a prompt or starting inference. Its short stderr diagnostic names the file, section and conflicting keys and directs the user to `cdx-chores doctor config`. The configuration report groups the three keys into one issue with one corrective action.

This excerpt omits unaffected sections, the platform and the version.

```text
cdx-chores doctor config

1 issue · 1 action

Configuration
  Discovery   automatic

Loaded files
  User        ~/.config/cdx-chores.toml · validation errors

[codex-bench]  invalid

Issues
  CONFIG_OPTION_CONFLICT  command · [codex-bench]
  user    ~/.config/cdx-chores.toml
    2:1    codex-model
    3:1    codex-speed
    4:1    case

Actions
  Remove case or remove codex-model and codex-speed.
```

For each issue, identify the affected scope, masked file path, section and relevant keys where available. Keep the same one-based `line:column` positions as JSON, including both sites of a conflicting definition. Omit positions when none exist, such as decoding failures. This excerpt shows the corresponding fields of one `configuration.issues` entry in `doctor config --json`.

```json
{
  "code": "CONFIG_OPTION_CONFLICT",
  "severity": "error",
  "source": "user",
  "scope": "command",
  "path": "~/.config/cdx-chores.toml",
  "section": "codex-bench",
  "keys": ["codex-model", "codex-speed", "case"],
  "lines": [2, 3, 4],
  "locations": [
    { "line": 2, "column": 1 },
    { "line": 3, "column": 1 },
    { "line": 4, "column": 1 }
  ],
  "action": "Remove case or remove codex-model and codex-speed."
}
```

### Separate overall health from section validity

The `doctor config --json` report includes `configuration.status`, package version, platform, file mode, source states, `issues` and `configuration.sections`. Key each section by its canonical path. Include workload counts only for a valid, visible benchmark section.

Use `healthy` or `invalid` for the overall status. Any configuration error makes the report invalid. Assign each visible section the first applicable status below.

| Section status | Meaning | `effective` |
| --- | --- | --- |
| `invalid` | The section has its own validation error. | `null` except for the theme rule below |
| `blocked` | A file-wide or global error prevents resolution, or a shared helper error blocks Interactive. | `null` |
| `valid` | Settings resolved successfully. | Map of values and sources |

Keep discovery evidence and issues visible. In the conflict example, only `codex-bench` is invalid. Show shared and Interactive settings and omit the benchmark workload.

**Theme rule.** When only the helper keys in `[cli]` fail validation and there is no file-wide or global failure, mark `cli` invalid but retain only the resolved `color-theme` in its effective map and text. Mark Interactive blocked unless it has its own error. Count each shared issue once with scope `helper`. The benchmark remains independent. A file-wide or global failure suppresses all effective settings, including the theme.

| Outcome | Behavior |
| --- | --- |
| Normal command blocked by applicable configuration error | Exit 2 with a concise stderr diagnostic before command work |
| `doctor config` with no errors, including absent optional files or disabled discovery | Emit the report and exit 0 |
| `doctor config` with any configuration error | Emit the report and exit 2. With `--json`, emit exactly one JSON document on stdout. |
| `doctor config --help` | Print help and exit 0 |
| Unsupported arguments to `doctor config` | Exit 2 with a usage diagnostic |
| General Doctor views | Preserve existing exit behavior and include configuration issues in the report |
| Interactive Doctor → **Configuration** | End the [session](../../src/cli/interactive/index.ts) after printing the report. Preserve the session's exit status even if another section is invalid. |

## Implementation Direction

Keep file values out of Commander defaults so [option conflicts](../../src/cli/commands/codex-bench.ts) apply only to arguments supplied together. Use one schema for all three formats. Identify helper commands and aliases independently of file sections. The [startup integration](../../src/cli/program/configuration.ts) must collect direct helper flags even when their file settings come from `[cli]` and keep Interactive flags local to that session. Reject empty lists for repeatable options and identify configurable options in command help.

### Schema generation

Share declarative section membership, key names, value kinds, repetition rules and choice sets between the [runtime schema](../../src/cli/configuration/schema.ts) and a standalone Node generator. Put the data in a small, dependency-free `.mjs` module with literal types preserved through JSDoc. Import it directly from the TypeScript validators and Node script. This avoids starting the CLI or loading its TypeScript import graph during generation. Keep descriptions, examples and JSON Schema construction in the build scripts. The CLI never loads the generated artifact.

Extend the [build command](../../package.json) in this order.

```sh
node scripts/generate-embedded-version.mjs && tsdown && node scripts/generate-config-schema.mjs
```

The [version generator](../../scripts/generate-embedded-version.mjs) embeds the version from [package.json](../../package.json) before bundling. The schema generator writes the final distribution file after [bundling](../../tsdown.config.ts). Declare `http://json-schema.org/draft-04/schema#` as the schema dialect and restrict `$ref` to fragments within the file. Create the destination directory, emit stable UTF-8 JSON with a final newline, skip identical writes and fail the build on generation or write errors. Keep the generated file out of Git. The package already includes `dist`.

Pass the selected format from the [loader](../../src/cli/configuration/loader.ts) to [file validation](../../src/cli/configuration/validation.ts) so the metadata exception works even when the displayed path is masked. Keep the private parser API unchanged.

### Loading and diagnostics

Use the [verified private parser](../plans/jobs/2026-12-13-internal-structured-data-parsing.md#cli-handoff) for TOML 1.1.0, strict JSON and JSONC with comments and trailing commas. Keep the dependency graph unchanged.

The CLI loader enforces **1 MiB (1,048,576 bytes) per selected file**, including any BOM and comments. Read at most one extra byte and reject overflow before decoding. Call [`decodeStructuredData` and `parseStructuredData`](../../src/structured-data/index.ts) in order, once each on success. Pass the decoded text unchanged, the selected format and no limit overrides.

For diagnostics, build `createPositionLookup(text)` once per file on demand. Use the exact decoded text to map offsets to [one-based locations](research-2026-12-13-internal-structured-data-parsing.md#decoding-and-source-locations). Include both definition sites in one issue for duplicates and incompatible definitions. Identify the limit and maximum for resource failures. Omit positions for discovery, read, byte-limit and decoding failures.

### Invocation snapshot

Resolve settings once per invocation. Execution and Doctor share the file mode, discovery evidence, source states, [section validity](#separate-overall-health-from-section-validity), effective values and their sources, checked workload counts and issues with safe locations. Keep checked counts for a valid default benchmark even when Doctor omits that section from its report. Preserve findings for unrelated sections. Once validation and location mapping finish, release the source text, parsed documents and position indexes. Interactive Doctor can then explain the startup settings without rereading files.

## Verification Scenarios

Run these checks through the packaged Node CLI where applicable, using synthetic sessions and workloads.

| Area | Expected verification |
| --- | --- |
| [Discovery](#user-directory-priority) | Directory priority beats extension priority. Check platform and XDG roots, missing and inaccessible paths, shadowed files, dangling links and [overlapping selections](#overlapping-selections) with masked paths. |
| [Loading](#loading-and-diagnostics) | Use small injected byte limits in routine tests. Manually verify the 1 MiB boundary with and without a BOM. Report both definition sites and omit positions for decoding failures. |
| [Startup and precedence](#source-priority) | Both Interactive entry points agree. Explicit and disabled modes skip discovery. Flag-like values and tokens after `--` cannot switch modes. Check project `[cli]` over user `[interactive]`, same-file Interactive overrides and explicit flags. Preserve unrelated settings and sources. |
| [Editor schema](#standalone-schema-verification) | Check generated constraints and package contents. Compare JSON and JSONC runtime results with the generated constraints. Check both local TOML associations manually with Taplo. With the artifact absent, verify unchanged CLI preferences, zero CLI access to schema references and no metadata values in diagnostics. |
| [Flag support](#flag-support-matrix) | TOML, JSONC and JSON enforce identical preference scope and normalization. Preserve case-sensitive IDs, including embedded `=`. Test boolean overrides and CLI-only controls. |
| [Codex execution](#codex-speed-and-reasoning-effort) | Check SDK effort compatibility, tier mappings, inheritance, [timeout boundaries](#codex-timeout-units) and analyzer overrides. Verify that direct header suggestions ignore shared helper settings. |
| [Benchmarks](#benchmark-selection-compatibility) | Reject conflicts. Compare replacements and duplicate pairs with generated trials. Test [overflow](#benchmark-workload-counts) at each step and recovery with smaller overrides. With `--json` and redirected stderr, unsafe counts exit 2 before prompt I/O or Codex startup. |
| [Validation](#validation-scope) | Reject former command sections. Distinguish global, shared helper and section errors. Verify the retained theme, unaffected commands and alias behavior. |
| [Session retention](#session-retention-presentation) | Check mode, source, consent timing and one-time display across retries. Cover exact fit, one column less, wrapping, both palettes, plain output and JSON. |
| [Doctor](#doctor-configuration-inspection) | Check option placement, help without discovery, issue counts and exit codes. Compare compact text with the full evidence in Details and JSON. Distinguish `[cli]` from CLI flags even when values match. Verify the Interactive snapshot and final return without another prompt. Configuration-only inspection never starts workflows, dependency checks or Codex. |

Use the [test catalog](../references/test-suite-case-matrices.md#current-catalog) and [testing guide](../guides/testing.md) to place checks. Reuse the [SDK](../../test/codex-benchmark/speed-wiring.codex.test.ts), [app-server](../../test/codex-benchmark/app-server-speed-wiring.codex.test.ts) and [helper](../../test/codex-adapters/direct/execution-transport.app.test.ts) fixtures.

## Related Plans

- [Unified CLI configuration and Doctor inspection](../plans/plan-2026-12-13-unified-cli-configuration.md) covers [shared helper defaults](../plans/plan-2026-12-13-unified-cli-configuration.md#phase-73-shared-codex-helper-defaults) and [schema generation](../plans/plan-2026-12-13-unified-cli-configuration.md#phase-74-configuration-schema-generation-and-editor-support). The [implementation record](../plans/jobs/2026-12-13-unified-cli-configuration.md#phase-8-documentation-and-final-verification) includes final verification and review results.

These completed plans describe the existing command contracts.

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
