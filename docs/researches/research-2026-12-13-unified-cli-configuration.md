---
title: "Unified CLI configuration and Doctor diagnostics"
created-date: 2026-12-13
status: in-progress
agent: codex
---

## Goal

Let users start `cdx-chores` with their usual Interactive preferences, override individual settings for a project and inspect where each value came from. Keep helper preferences independent of benchmark comparisons.

This design covers [configuration precedence](#configuration-precedence), [`--config` and `--no-config`](#select-or-bypass-files-for-one-invocation) and [`doctor config`](#doctor-configuration-inspection). Implementation and verification are pending. The [environment guide](../guides/environment-variables.md) describes current controls. This research takes up the file configuration work identified in [Codex execution research](research-2026-08-21-codex-execution-configuration.md#codex-information-discovery).

## Current Behavior

In a TTY, [bare startup](../../src/command.ts) opens the menu directly. The [explicit Interactive command](../../src/cli/commands/index.ts) first parses execution and timeout options. Both enter the same [Interactive session](../../src/cli/interactive/session.ts). The [path prompt](../../src/cli/prompts/path-config.ts) reads its own environment settings. A loader attached only to the explicit command would miss the primary use case.

The [option definitions](../../src/cli/options/codex-execution-option.ts) and [benchmark command](../../src/cli/commands/codex-bench.ts) already assign different meanings to the same flags.

| Setting | [Interactive and supported helpers](../guides/codex-execution-configuration.md#command-scope) | [Codex benchmark](../guides/codex-benchmark.md#run-a-comparison) |
| --- | --- | --- |
| Model and speed | One of each, omitted values inherit from Codex | Repeated values form a matrix, or repeated `--case` entries specify ordered pairs |
| Provider and reasoning effort | One of each, reasoning defaults to `low` | One of each for the invocation, reasoning inherits from Codex |
| [Timeout](../guides/codex-timeouts-retries-and-recovery.md) | Per request attempt where supported | No `--codex-timeout` option |

The [reasoning validator](../../src/utils/codex-execution.ts) accepts `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, `ultra` and `persistent`. Provider and model support can vary. For benchmark reasoning, inheritance means omitting the override. Neither `--codex-reasoning-effort` nor `--codex-speed` accepts the literal `inherit` today. In `--case model-a=inherit` it applies only to that case's speed.[^cases]

The [benchmark CLI tests](../../test/codex-benchmark/benchmark-cli.codex.test.ts) cover conflicts before inference. A parser check with the benchmark action replaced by a capture function confirmed that the CLI rejects `--case` with either matrix flag in both argument orders, even for identical model IDs or speeds. The parser accepted repeated cases with a single provider, effort and run count.

## Settled Decisions

### Use public flags as the vocabulary

Configuration files are **versionless**. Start with the relevant command sections. The running `cdx-chores` package determines which sections, keys, values and combinations it accepts. Treat a top-level `version` key like any other unknown root key.

Use the command's long flag name without the leading `--`. Preserve the flag's command scope, accepted values and repetition rules. For example, `codex-model` takes one ID in Interactive and an ordered list in the benchmark. Each command has its own section. There is no shared `[codex]` section or per-setting `reset` key. For reasoning and speed, use the same inheritance rules as the CLI.

Keep [path prompt controls](../guides/environment-variables.md#interactive-path-prompts) and executable selection in the environment. Preserve [color suppression](../guides/cli-output-and-color.md#disable-color-explicitly), Codex authentication and `CODEX_HOME`. Only existing, documented environment variables with equivalent preferences participate in precedence.

### Configuration precedence

**Priority 1 is highest.** First select which files to load. Then resolve each preference by source. `--config` selects a file. An explicit option such as `--codex-model` overrides the corresponding value in that file for this invocation.

#### Select or bypass files for one invocation

| File mode | Interactive example | Files consulted |
| --- | --- | --- |
| Automatic | `cdx-chores` or `cdx-chores interactive` | At most one user file and one project file |
| Explicit | `cdx-chores --config ./alternative.toml` | Only the named file, with the same allowed preferences as a user file |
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

For each [allowed preference](#allowed-preferences), read the selected mode's column from top to bottom. Use the first source that supplies a value.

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
codex-timeout = "60s"
```

The following command overrides only the model.

```sh
cdx-chores --config ./alternative.toml interactive --codex-model model-c
```

| Preference | `alternative.toml` | Explicit CLI option | Effective value |
| --- | --- | --- | --- |
| `codex-model` | `model-a` | `--codex-model model-c` | **`model-c`** |
| `codex-speed` | `fast` | — | `fast` |
| `codex-timeout` | `60s` | — | `60s` |

The session keeps the file's speed and timeout. The command leaves `alternative.toml` unchanged.

#### Unavailable roots and inspection errors

Accept absolute Unix roots and fully qualified Windows drive or UNC roots.[^paths] Without a valid XDG override, use `HOME` on Unix or `USERPROFILE` on Windows. If the variable is missing, empty or unusable, try the operating system's home directory through Node.[^home] If that lookup also fails, omit home-based candidates. Never resolve an unavailable root relative to the working directory.

On Windows, use a valid `APPDATA` even if the profile is unavailable. If `APPDATA` is missing, empty or unusable, try `AppData\Roaming` under the resolved profile. Doctor identifies whether a root came from an environment variable, the operating system or the conventional roaming path. If no user root is available, report that state and continue project discovery.

Continue past absent files and directories. If a permission or I/O error prevents checking a higher-priority candidate, stop that search and fail normal execution. Doctor reports the affected scope, aliased path and error. Once a file is selected, errors checking shadowed candidates cannot change that selection.

### Allowed preferences

Only the preferences below are eligible for file configuration where the command supports them. An automatically discovered project file cannot increase the benchmark workload, change providers, enable assistance, authorize writes or bypass confirmation.

| Source | Preferences |
| --- | --- |
| User, explicit and project files | Global `color-theme`, helper `codex-model`, `codex-speed`, `codex-reasoning-effort` and `codex-timeout`, plus `session-retention = "keep"` |
| User, explicit and project files, benchmark only | `compact` and `show-token-usage` |
| User and explicit files only | `codex-provider`, `session-retention = "archive"` and benchmark `codex-model`, `codex-speed`, `case`, `runs` and `codex-reasoning-effort` |
| CLI only | Session deletion, prompt files, prompt disclosure, JSON output, input and output paths, destructive operations and approvals |

Use the positive boolean key in files. The proposed `--no-compact` and `--no-show-token-usage` flags turn off the corresponding benchmark preferences for one invocation. Reject simultaneous positive and negative forms of the same flag. An omitted flag leaves the configured value intact.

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

[rename.batch]
codex-timeout = "90s"

[codex-bench]
codex-model = ["model-a", "model-b"]
codex-speed = ["standard", "fast"]
codex-reasoning-effort = "medium"
runs = 1
```

### Benchmark selection compatibility

Resolve **`codex-model`, `codex-speed` and `case` together**. If the CLI supplies any of the three, use only the CLI selection. Otherwise use the comparison from the user file or explicit file. This prevents a model-only override from silently running against every configured speed. Supply both axes on the CLI to keep a specific speed list.

Check each file and the explicit CLI arguments independently. Reject `case` alongside either matrix key in the same source, even when a higher-priority source would replace the selection. Parse each `MODEL=SPEED` entry at the last `=` and preserve inherited speed, order and repeated pairs. Never append cases across sources. An omitted matrix axis inherits from Codex. If no source supplies a selection, both axes inherit.

For example, this alternative file selects two pairs.

```toml
[codex-bench]
case = ["model-a=inherit", "model-b=fast"]
codex-reasoning-effort = "high"
runs = 1
```

Both pairs request `high`. Provider, reasoning effort, run count, session retention and display preferences resolve independently of pair selection.

| Lower-priority selection | Higher-priority input | Effective comparison |
| --- | --- | --- |
| Matrix with two speeds | `--codex-model model-c` | Only `model-c`, inherited speed |
| Ordered cases | `--codex-speed fast` | Inherited model at `fast` |
| Matrix or cases | `--case model-c=fast` | Exactly that pair |
| Matrix or cases | `--runs 1`, `--compact` or `--codex-reasoning-effort high` | Existing comparison with only the named preference changed |

For example, start with the user file's matrix, set `compact = true` in the project file's `[codex-bench]` section and pass only `--codex-model model-c` on the CLI. The result uses `model-c`, inherited speed, `medium` reasoning, one measured run and compact output. Setting `case` in the project file would fail validation.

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

Label the target and show each safe effective value by long flag name and source. Interactive Doctor reports the active session's settings even if files change after startup. Label delegated values as inherited without guessing the model or effort Codex will use.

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
- Exercise `--config ./alternative.toml` with broken automatic candidates. Verify exclusive loading, user-level permissions and bare TTY routing. In Interactive Doctor, confirm that an explicit `--codex-model` is attributed to the CLI while speed and timeout retain the explicit file as their source. Check relative and absolute paths, all three extensions, missing and unreadable files, repeated paths, conflicting file controls and masked external paths in Doctor.
- Compare `--no-config` with an invocation in an empty configuration environment, keeping all environment variables fixed. Verify that broken files are never probed, TTY startup still works and Doctor distinguishes disabled from missing files. Check that flag-like option values and arguments after `--` cannot trigger the bypass.
- Exercise the benchmark table without live requests. Check same-source conflicts, repeated pairs, full replacement within matrix mode, three-source transitions and independent overrides. Compare Doctor's counts with generated trials. Verify helper choices never add benchmark trials or change inherited reasoning.
- Run the conflict example through normal Interactive and benchmark routing. Verify that only the benchmark is blocked. Inspect both targets and check one issue, one action, matching lines, exit 2 and parseable JSON. Confirm only the affected target loses its effective values and no focused view starts dependency or Codex checks.
- Reject unknown root keys, unknown sections, unsupported options, duplicate keys, malformed values and disallowed project settings at the specified scope. Test both negative display flags and simultaneous positive and negative forms.
- Check aliases in text, JSON and errors using synthetic home names. Assert that each platform omits unrelated fields, including when foreign environment variables are present. Verify broken selected files and malformed shadowed files separately.

## Related Plans

These completed plans describe the existing command contracts. No implementation plan exists yet for unified files.

- [Codex execution configuration](../plans/plan-2026-09-05-codex-execution-configuration.md)
- [Codex CLI benchmark](../plans/plan-2026-11-18-codex-cli-benchmark.md)
- [Doctor output information hierarchy](../plans/plan-2026-08-16-doctor-output-information-hierarchy.md)

## References

[^windows]: [Microsoft known folders, FOLDERID_RoamingAppData](https://learn.microsoft.com/en-us/windows/win32/shell/knownfolderid#folderid_roamingappdata)
[^xdg]: [XDG Base Directory Specification](https://specifications.freedesktop.org/basedir/latest/)
[^node]: [Node.js process.platform](https://nodejs.org/api/process.html#processplatform)
[^paths]: [Node.js Windows and POSIX path handling](https://nodejs.org/api/path.html#windows-vs-posix)
[^home]: [Node.js OS-provided home directory](https://nodejs.org/api/os.html#osuserinfooptions)
[^cases]: [Benchmark pairs and repetition rules](../guides/codex-benchmark.md#compare-specific-pairs)
