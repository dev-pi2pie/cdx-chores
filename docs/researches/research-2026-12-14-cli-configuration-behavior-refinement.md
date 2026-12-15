---
title: "CLI configuration behavior refinement"
created-date: 2026-12-14
modified-date: 2026-12-15
status: in-progress
agent: codex
---

## Goal

Let users keep personal and project defaults, select a higher-priority configuration or reuse a group of options in one command. A user should be able to predict which files contribute, how many benchmark comparisons they request and which display preferences apply.

This research extends the [unified CLI configuration design](research-2026-12-13-unified-cli-configuration.md). The observations below describe the CLI before this revision. The settled decisions describe the target behavior.

## Scope

This revision covers global option handling and configuration resolution, including file discovery, source precedence, Preset composition and configuration inspection. Global options control file selection and presentation across commands. The new `no-color` and `path-style` preferences join `color-theme` in `[cli]`.

Each configuration section defines which preferences a file can supply. The `[cli]` section also provides shared helper settings, `[interactive]` provides Interactive overrides and `[codex-bench]` retains its nine existing benchmark keys. This revision changes how repeatable benchmark preferences combine with CLI flags.

Commands retain their existing option scope, syntax, argument parsing and workflow behavior. For example, `--config` can appear before or after `codex-bench`, while `--runs` still belongs after `codex-bench`.

## Current Behavior

Checks against `0.2.3-canary.4` and `0.2.3-canary.5` reproduced a placement difference. Both accepted `--config FILE doctor config`. Both returned usage status `2` for `doctor --config FILE config` and `doctor config --config FILE`. The argument normalizer checks the Doctor command before it extracts global options.[^argv]

In both builds, simulated `codex-bench` runs loaded the named file before, after and between benchmark options. Repeated CLI cases retained their order and duplicates. They replaced the whole file comparison while unrelated file settings survived. This can make a loaded file appear to have been ignored.[^bench]

Today `--config` skips automatic discovery. The loader handles shared User and Project files, and the resolver chooses a single source for a benchmark comparison. The only global display preference in the file schema is `color-theme`. Repeated path switches are accepted and the last valid CLI theme wins when all supplied themes are valid.[^loading][^resolution][^display]

## Settled Decisions

### Sources and priority

Automatic discovery selects at most one **User** file and one **Project** file. A single `--config FILE` can add a third distinct file, including one shadowed during either automatic search. The file's role determines how it combines with individual flags.

| Priority, highest first | Source | Contribution |
| --- | --- | --- |
| 1 | Individual CLI options | Override scalar settings and supply command-specific options. |
| 2 | Explicit User, Explicit Project or Preset | Supply preferences from the named file. Insert repeatable Preset entries at the selector's position. |
| 3 | Automatic Project | Supply working-directory preferences. |
| 4 | Automatic User | Supply personal preferences. |
| 5 | Defaults and inheritance | Use application defaults or leave supported settings to Codex. |

Resolve each scalar independently. An omitted key leaves the next source eligible. An explicit `false` counts as a value. Preserve [section precedence](research-2026-12-13-unified-cli-configuration.md#source-priority), including the same-file `[interactive]` override of `[cli]` helper settings. Benchmark execution preferences remain independent of helper preferences. Files cannot activate workflows or grant consent.

For example, the automatic User file sets `runs = 2` and `session-retention = "archive"`. The automatic Project file sets `runs = 5` and `compact = true`. All three selections below keep archive retention and compact output. Only the run count changes.

| Named file | Distinct files loaded | Effective `runs` |
| --- | ---: | --- |
| None | 2 | 5 from Project |
| A different reserved User file setting `runs = 3` | 3 | 3 from Explicit User |
| The automatically selected User file itself | 2 | 2 from Explicit User |

### File selectors

| `--config FILE` | `--no-auto-config` | `--no-config` | Result |
| --- | --- | --- | --- |
| — | — | — | Search User and Project locations. |
| Yes | — | — | Search both locations and include the named file. |
| — | Yes | — | Skip automatic discovery. No file selected. |
| Yes | Yes | — | Load only the named file as a Preset. |
| — | — | Yes | Disable all cdx-chores configuration files. |
| — | Yes | Yes | Disable all cdx-chores configuration files. |
| Yes | — | Yes | Reject conflicting selectors. |
| Yes | Yes | Yes | Reject conflicting selectors. |

Selector order does not affect file selection. Reject a second occurrence of any selector, even if it names the same file or repeats a disabling flag. Reject duplicates, conflicts and a missing `--config` argument before discovery. Skipped scopes perform no file searches, reads or validation. Individual CLI flags, environment controls and Codex's own configuration remain available.

### Discovery modes

Choose `configuration.mode` from the validated selectors before inspecting the filesystem. The mode describes which searches the invocation requests. Missing files, unavailable roots, shared selections and validation failures do not change it.

| Automatic search | Named file | JSON mode | Doctor text |
| --- | --- | --- | --- |
| Yes | No | `automatic` | `automatic` |
| Yes | Yes | `combined` | `combined (automatic + explicit)` |
| No | Yes | `explicit` | `explicit (automatic skipped)` |
| No | No | `disabled` | `disabled` |

For example, `--config benchmark.toml` selects `combined` even if neither automatic search finds a file. Adding `--no-auto-config` selects `explicit`. Both commands can load just the same Preset. In `explicit` and `disabled` modes, report User and Project as `skipped` in JSON. Reserve `missing` for a search that ran and found no file.

Keep the full discovery label, file roles, masked paths and sharing notes at every terminal width. Measure visible text before styling. Move the explanation or sharing note to a continuation line when necessary, then stack and wrap fields on narrower terminals. JSON is independent of terminal width.[^layout]

### Global option placement and repetition

Accept selectors and display options before the command, between nested command names and around complete command-specific options. These forms select the same configuration for inspection.

```sh
cdx-chores --config preferences.toml doctor config
cdx-chores doctor --config preferences.toml config
cdx-chores doctor config --config preferences.toml
cdx-chores doctor config --config=preferences.toml --json
cdx-chores doctor config --json --config preferences.toml --no-color
```

| Logical option | CLI spellings | Limit per invocation |
| --- | --- | --- |
| Named file | `--config FILE`, `--config=FILE` | One combined |
| Skip automatic discovery | `--no-auto-config` | One |
| Disable all files | `--no-config` | One |
| Absolute path display | `--absolute`, `--abs` | One combined |
| Suppress color | `--no-color` | One |
| Palette | `--color-theme THEME`, `--color-theme=THEME` | One combined |

Reject duplicate logical options even across subcommands or with identical values. Allow `--no-color` with `--color-theme`. A value supplied by a file does not count as a CLI occurrence.

Preserve the existing parser's distinction between local values and global options. For example, after an option that requires a text value, the parser can consume `--config` as literal text. In the same position it treats `--abs` or `--no-color` as a global option and can take the following word as the local value. Keep those outcomes unchanged. Apply the same parsing rule to `--no-auto-config` as to `--no-config`. Only global occurrences count toward the limits above.

Tokens after `--` cannot select files or change display settings. Keep help and version available without loading preferences. Moving a selector can change the order of repeatable Preset entries. It never changes scalar priority.

### Reserved paths and Presets

A **Preset** is an explicitly selected file that supplies a group of supported preferences for the current invocation. It follows the same section and key restrictions as User and Project files. The file's role determines how those preferences combine with individual CLI options.

With automatic discovery enabled, classify the requested filename and its containing directory using the [existing discovery locations](../guides/cli-configuration.md#where-files-are-found). Reserve exactly `cdx-chores.toml`, `cdx-chores.jsonc` and `cdx-chores.json`. The following examples assume the usual Unix User directories and a separate working directory.

| Requested name and location | Example | Role |
| --- | --- | --- |
| Reserved name directly in the working directory | `./cdx-chores.jsonc` | Explicit Project |
| Reserved name directly in any effective User search directory | `~/.config/cdx-chores/cdx-chores.toml` | Explicit User |
| Reserved name elsewhere | `./presets/cdx-chores.toml` | Preset |
| Custom filename with a supported extension | `~/.config/benchmark.toml` | Preset |
| Any supported file with `--no-auto-config` | `./cdx-chores.jsonc` | Preset |

Use the invocation's working directory for Project scope, without searching ancestors. Project wins when the directory also qualifies as User. Include lower-ranked User candidate directories even if an earlier candidate wins automatic discovery. A valid `XDG_CONFIG_HOME` replaces the usual User directories with its `cdx-chores` subdirectory and the override root. Preserve platform-specific home and roaming fallbacks for absent or invalid overrides.[^paths]

Follow directory aliases to identify the containing directory. On POSIX, traverse symlinks before interpreting `..`. Keep the requested final filename for classification and format selection. For example, `benchmark.toml` linking to `./cdx-chores.toml` remains a Preset. A directory alias pointing to the working directory makes `alias/cdx-chores.toml` an Explicit Project selection.

### Shared physical files

Compare identities on the opened file handles across all selections. This covers identical paths, symbolic links and hard links. Separate files with identical contents remain independent.[^loading]

- Read, parse, validate and apply each shared file once. Explicit selection takes priority over Project, then User. Preserve the explicit role, including Preset semantics for a custom filename.
- Retain all selection relationships for Doctor and count each issue once. Never promote another shadowed candidate to fill a shared selection.
- If selected names imply conflicting formats for one physical file, report one file-wide conflict with the masked paths and formats. Skip parsing that file.

### Configuration preference resolution

All file roles support the same nine keys in `[codex-bench]`. The defaults below apply when no source supplies a value. Inherited values come from Codex. Use a nonempty array for each list, even for a single entry.[^display][^resolution]

| Configuration key | File value | Default | Resolution |
| --- | --- | --- | --- |
| `case` | String array of `MODEL=SPEED` pairs | Unset | Comparison |
| `codex-model` | String array | Inherited | Comparison |
| `codex-speed` | String array | Inherited | Comparison |
| `codex-provider` | String | Inherited | Scalar |
| `codex-reasoning-effort` | String | Inherited | Scalar |
| `session-retention` | String | `keep` | Scalar |
| `runs` | Positive safe integer | `3` | Scalar |
| `compact` | Boolean | `false` | Scalar |
| `show-token-usage` | Boolean | `false` | Scalar |

#### Scalar and boolean preferences

Resolve the six scalar preferences independently. A CLI value wins in either position relative to `--config`. For example, `--no-compact` overrides a Preset's `compact = true` and leaves its `show-token-usage` value intact. Supplying both `--compact` and `--no-compact` on the command line still causes a conflict.[^bench]

#### Benchmark comparisons and repeatable options

Treat `case`, `codex-model` and `codex-speed` in `[codex-bench]` as one comparison. Across automatic and explicitly selected reserved files, the highest-priority source supplying any comparison key replaces the entire lower-priority comparison. A source supplying only `runs`, retention or display options leaves the comparison intact. An omitted matrix axis inherits from Codex.[^bench]

A Preset and individual CLI flags together form one invocation comparison. If either supplies a comparison key, the result replaces the entire inherited comparison. This prevents a CLI model from silently running against every inherited speed. Insert each Preset list at the argument position of `--config`, preserving the file's list order, CLI occurrence order and intentional duplicates. Apply this independently to each matrix axis. Models and speeds form a Cartesian product. Keep existing command-specific repetition rules elsewhere.

| Selected file contents | Additional CLI option | Explicit User or Project | Preset |
| --- | --- | --- | --- |
| Cases A, B | `--case C=fast` after the file | C | A, B, C |
| Cases A, B | `--codex-model C` | C with inherited speed | Reject incompatible modes |
| Models A, B and speed `fast` | `--codex-speed standard` after the file | Inherited model at Standard | A and B at Fast and Standard |
| `runs = 3` | `--runs 1` after `codex-bench`, on either side of `--config FILE` | One measured trial per pair | One measured trial per pair |

For example, save these preferences in `benchmark.toml`.

```toml
[codex-bench]
case = ["A=fast", "B=standard"]
runs = 3
session-retention = "archive"
```

```sh
cdx-chores codex-bench --case C=fast --runs 1 --config benchmark.toml --case D=standard
```

Each round uses **C → A → B → D**. The earlier `--runs 1` wins and retention remains `archive`. Moving the selector to the end gives **C → D → A → B**. Selecting the same preferences as an Explicit Project file gives **C → D** because the CLI comparison replaces the reserved comparison.

Doctor estimates the workload from resolved file preferences and defaults, including the selected Preset. Individual benchmark flags apply only to the benchmark invocation. In this example the totals happen to match even though the comparisons and measured rounds differ.

| Invocation | Pairs | Warm-ups | Measured trials | Total |
| --- | ---: | ---: | ---: | ---: |
| `cdx-chores doctor config --config benchmark.toml` | 2 | 2 | 6 | 8 |
| Benchmark command above with two additional cases and `--runs 1` | 4 | 4 | 4 | 8 |

Reject cases mixed with either matrix axis within one `[codex-bench]` section, within CLI arguments or across a Preset and CLI arguments. For a Preset conflict, identify the file setting and conflicting flag. A selector between two `--runs` flags still leaves a duplicate CLI option.

### Persistent display preferences

Use the following defaults in `[cli]` only, across TOML, JSONC and JSON.

```toml
[cli]
color-theme = "auto"
no-color = false
path-style = "relative"
```

| Key | Accepted values | CLI override |
| --- | --- | --- |
| `color-theme` | `auto`, `light`, `dark` | `--color-theme` |
| `no-color` | Native boolean | `--no-color` sets `true` |
| `path-style` | `relative`, `absolute` | `--absolute` or `--abs` selects `absolute` |

Normalize the string choices case-insensitively to lowercase. Reject `abs` and `rel` as file values, quoted booleans and numeric substitutes. Keep the existing CLI spellings. Neither switch provides a reverse override for a saved preference.

Keep color suppression independent of palette selection. A winning `no-color = false` allows normal terminal detection. The presence of `NO_COLOR`, disabled runtime styling, `--no-color` or an ineligible output stream still suppresses color. Check stdout and stderr independently.[^color]

Apply `path-style` to paths that already honor the display preference. Preserve file resolution, destination selection and configuration path masking, including JSON and diagnostics. Absolute display can expose local paths in ordinary reports.[^display]

### Validation and Doctor

Validate every distinct selected document independently before resolution. Reject unsupported settings, incorrect types, unrecognized values and conflicting selections within their [validation scopes](research-2026-12-13-unified-cli-configuration.md#validation-scope). Continue inspecting other selected files after a failure. An override cannot hide an error in a loaded file or cause a fallback to a lower-priority value.

Preserve Doctor's section statuses. A section with its own error is `invalid`. A section that cannot resolve because of an error elsewhere is `blocked`. A successfully resolved section is `valid`. A file-wide or global error suppresses all effective settings. Errors in `[cli]` display preferences have global scope.

Check the combined workload only after resolving valid values and composing repeatable entries. Count duplicates, matrix products and warm-ups before expansion. A smaller override can recover from an unsafe combined total.[^counts]

Keep `doctor config` focused on discovery, loaded files, effective preferences, the configured workload and issues. Preserve `--json` and `--help` as its only local options. Reject `doctor --json config` and workflow flags. Preserve the existing report structure, masking, exit behavior and Interactive startup snapshot.[^doctor]

#### Source attribution and shared selections

In `configuration.sources`, `source` identifies how a file was selected, `role` describes how that selection participates in resolution and `state` records the discovery outcome. Give each classified selection its own role, including shared selections. Omit `role` when there is no classified selection, such as a missing or skipped automatic source.

| `source` | `role` | Doctor label |
| --- | --- | --- |
| `user` | `user` | User |
| `project` | `project` | Project |
| `explicit` | `explicit-user` | Explicit User |
| `explicit` | `explicit-project` | Explicit Project |
| `explicit` | `preset` | Preset |

Keep a text row for every selected path. Annotate shared rows with the supplying role. In JSON, only entries with `state: "shared"` carry `sharedWith`. Its value is the supplying selection's `source` identifier. Point directly to the final owner, even when multiple paths have the same masked label. Shared entries reflect the owner's validation result and each issue appears once.

For example, suppose the two automatic selections and a custom Preset all refer to the same TOML file. Both automatic entries have `sharedWith: "explicit"`. The Preset supplies the file once.

```text
Configuration
  Discovery   combined (automatic + explicit)

Loaded files
  User        ~/.config/cdx-chores/cdx-chores.toml · shared with Preset
  Project     ./cdx-chores.toml · shared with Preset
  Preset      ./benchmark.toml
```

When benchmark execution rejects a conflict or an unsafe workload, identify every contributing setting and its source. If a Preset and CLI flags both supply cases, name both contributors to `case` and the source of the effective `runs` for a workload error. Keep these invocation details in the benchmark diagnostic. Doctor only sees the configured comparison.

For file-supplied values, show the supplying role and section in text. Keep `source` and `sourceSection` on effective values in JSON. Look up the role through `configuration.sources`. In this separate example with three distinct files, a Preset overrides the Project's color suppression setting and leaves its path style intact.

```text
Loaded files
  User        ~/.config/cdx-chores/cdx-chores.toml
  Project     ./cdx-chores.toml
  Preset      ./benchmark.toml

[cli]
  color-theme             auto (default)
  no-color                false (preset [cli])
  path-style              absolute (project [cli])
```

#### Rejected helper preference with valid display preferences

Suppose a user copies the speed from a benchmark case into the shared helper settings.

```toml
[cli]
codex-speed = "inherit"
color-theme = "dark"
no-color = true
path-style = "absolute"

[codex-bench]
case = ["model-a=inherit"]
```

The benchmark case accepts `inherit`. Standalone `codex-speed` accepts only `standard`, `fast` and `ultrafast`. Omit the helper setting to let the next source supply the speed. If no source specifies a speed, the helper inherits it from Codex.[^bench]

Reject the shared helper preference and block supported direct helper commands and both Interactive entry points. Extend the [existing theme rule](research-2026-12-13-unified-cli-configuration.md#separate-overall-health-from-section-validity) to all three display preferences. Unaffected commands retain the dark palette selection, suppress color and display absolute paths where supported. The benchmark uses its own case with inherited speed.

Doctor reports the offending file and key once. It marks `[cli]` `invalid` and retains only the three display preferences and their sources in the text section and in `configuration.sections.cli.effective` in JSON. It marks `[interactive]` `blocked` unless that section has its own error. Here `[codex-bench]` remains `valid`.

#### Recognized speed unavailable for the selected model

Consider a separate file with two benchmark cases and one measured round.

```toml
[codex-bench]
case = ["model-a=fast", "model-b=ultrafast"]
runs = 1
```

Both speeds are recognized. Doctor marks `[codex-bench]` `valid` and counts both requested pairs, giving two warm-ups and two measured trials. Doctor does not query the model catalog or check account access.

During execution, suppose the simulated catalog advertises Fast for `model-a` and omits Ultrafast for `model-b`. The benchmark runs the supported case and reports `model-b=ultrafast` as `unavailable` without substituting a different speed. The configuration remains valid.[^availability]

## Compatibility and Migration

Use a short note in the configuration guide naming the first canary that ships the revision. Suggested wording for that release follows.

> `--config` now supplements automatic User and Project settings. Use `--no-auto-config --config FILE` to isolate a file. Global configuration and display options can appear around subcommands. Supply each once, including aliases.
>
> Isolated files act as Presets. Benchmark comparison flags previously replaced the file comparison. They now combine with Preset entries, which can add trials or cause conflicts. For example, Preset cases conflict with `--codex-model` or `--codex-speed`. To choose the entire comparison on the command line, keep only scalar benchmark settings in the isolated Preset.
>
> Use `doctor config` to inspect the configured workload. Benchmark flags such as `--case` and `--runs` can change the comparisons and trial counts when you run the benchmark.

Call out that inherited settings can change the provider, workload and session retention, including deletion of newly created sessions. Show how to compare `doctor config --config FILE` with `doctor config --no-auto-config --config FILE` before running a workflow. Align command help, the README, affected guides and editor examples with the shipping behavior.

## Implementation Direction

Preserve selector and repeatable option positions during argument normalization. Resolve the file role independently from physical identity. Keep CLI occurrence checks separate from file preferences so a scalar flag can override a saved value without triggering duplicate detection.[^argv][^resolution]

Use the shared configuration snapshot for execution and Doctor. Keep runtime validation and generated editor constraints aligned with the common schema. Apply resolved presentation preferences to direct commands and both Interactive entry points.[^display][^doctor]

## Verification Scenarios

These checks describe expected behavior for the revision.

| Scenario | Condition | Expected outcome |
| --- | --- | --- |
| Global option placement | Move global options around command names and complete local options. Include `--`. | Tokens after `--` stay positional. Help and version skip discovery. |
| Local argument boundaries | Exercise existing command tests for required values that resemble selectors or display flags. Compare `--no-auto-config` with `--no-config`. | Preserve existing parsing outcomes. A token consumed as a local value neither selects files nor counts as a duplicate global option. |
| Conflicting selectors | Combine `--config FILE` with `--no-config` in either order. | Reject before discovery. Check all eight selector combinations against the selector table. |
| Repeated global option | Supply `--absolute` and `--abs` in either order, repeat a theme or repeat a selector. | Reject each duplicate, including identical values across subcommands. |
| Discovery | Vary Unix and Windows roots, valid and invalid XDG overrides, shadowed candidates and overlapping User and Project directories. | Select the expected files and roles. Never probe disabled scopes. |
| Discovery modes | Name a file with both automatic files absent. Repeat with automatic discovery disabled, then omit the named file in both modes. | Report `combined`, `explicit`, `automatic` and `disabled`, respectively. Distinguish missing files from skipped searches. |
| Reserved name in isolation | Name the working directory's `cdx-chores.toml` with and without `--no-auto-config`. | The isolated selection is a Preset. With automatic discovery enabled the named file is Explicit Project. |
| File identity | Exercise three distinct files, pairwise and three-way overlaps, directory aliases, file links and POSIX parent traversal. | Apply each physical file once. Report conflicting formats once. |
| Shared selections | Select one file through User, Project and a custom Preset. Repeat with a reserved explicit name and exercise identical masked labels. | Keep every selection row. Both shared entries point directly to `explicit`. Attribute values and issues once. |
| Terminal width | Render discovery explanations and sharing notes with long role labels and wide characters at several widths. | Text wraps without losing content or joining labels to paths. JSON stays unchanged. |
| Benchmark preferences | Check all nine keys across file roles using separate case and matrix examples. | Each role accepts the same keys and value types. |
| Benchmark flag placement | Move `--config FILE` around `codex-bench` and `--runs 1`. Also try `cdx-chores --runs 1 codex-bench`. | Accept the selector in all three positions. Reject `--runs` before `codex-bench`. |
| Boolean overrides | Override Preset values with `--no-compact` and `--show-token-usage` on either side of `--config`. | Both CLI values win. Opposing CLI flags for the same key still conflict. |
| Partial matrix replacement | Select a Preset supplying only `codex-speed` over a Project matrix with `runs = 5`. | The benchmark uses the Preset speeds, inherits the model from Codex and keeps five measured trials per pair. |
| Benchmark composition | Compare reserved files and Presets with split CLI lists, duplicates, both matrix axes and scalar overrides. | Simulated trial order and counts follow the selected role. Scalar flags win regardless of selector placement. |
| Configured workload | Compare Doctor with the simulated four-case invocation above. | Doctor counts two pairs and six measured trials. Execution schedules four pairs and four measured trials. |
| Conflicting benchmark selections | Combine Preset cases with `--codex-model` before or after the selector. | Identify both selections and reject before Codex starts. |
| Combined workload diagnostics | Add CLI cases to a Preset so that the combined workload exceeds the safe limit at the resolved run count. | Reject before expansion and identify both sources of cases and the source of `runs`. |
| Overridden configuration error | Supply `runs = -1` in a loaded file and `--runs 1` on the CLI. | Block the benchmark. A smaller override can reduce an unsafe workload when each input is valid. |
| Rejected helper preference | Use standalone `codex-speed = "inherit"` in the first scenario. | Block direct helpers and both Interactive entry points. Both Doctor formats retain exactly the three display settings and sources under `[cli]`. A simulated benchmark displays an absolute prompt file path without color. |
| Rejected display preference | Set `path-style = "abs"` in `[cli]`. | Block configuration-dependent execution globally. Doctor reports the issue and suppresses all effective settings. |
| Unavailable model capability | Use the second scenario with Ultrafast unavailable for `model-b`. | Doctor counts both pairs. The benchmark reports the unavailable case and continues with the supported case. |
| Display and Doctor | Exercise native booleans, mixed-case choices, redirected streams and both Interactive entry points. | Preserve color suppression, path masking and source attribution in text and JSON. |
| Distribution | Check `no-color` and `path-style` in the packaged Node CLI and generated editor schema across TOML, JSONC and JSON. | Both accept native booleans for `no-color` and `relative` or `absolute` for `path-style` in `[cli]`. Both reject quoted booleans, `abs` and placement in other sections. Preserve [runtime-only checks](../guides/codex-execution-configuration.md#editor-schema). |

## Related Plans

- [CLI configuration behavior refinement](../plans/plan-2026-12-15-cli-configuration-behavior-refinement.md) covers the implementation phases and verification criteria for this revision. The [implementation record](../plans/jobs/2026-12-15-cli-configuration-behavior-refinement.md) tracks verification and review results.
- [Unified CLI configuration and Doctor inspection](../plans/plan-2026-12-13-unified-cli-configuration.md) and its [implementation record](../plans/jobs/2026-12-13-unified-cli-configuration.md) document the original behavior.
- [Adaptive CLI presentation](../plans/plan-2026-12-04-adaptive-cli-presentation.md) covers existing palette and terminal behavior.

## References

[^argv]: [Argument normalization](../../src/cli/program/argv.ts) and [CLI startup](../../src/command.ts).
[^bench]: [Benchmark comparisons](../guides/codex-benchmark.md#configure-a-comparison), [command options](../../src/cli/commands/codex-bench.ts) and [simulated benchmark checks](../../test/codex-benchmark/benchmark-configuration.app.test.ts).
[^availability]: [Benchmark catalog lookup](../../src/adapters/codex/benchmark/catalog.ts) and [unavailable speed handling](../guides/codex-benchmark.md#when-another-trial-can-start).
[^loading]: [Discovery](../../src/cli/configuration/discovery.ts), [loader](../../src/cli/configuration/loader.ts) and [file identity checks](../../test/cli-foundations/configuration/loader.app.test.ts).
[^resolution]: [Validation](../../src/cli/configuration/validation.ts), [preference resolution](../../src/cli/configuration/resolution.ts) and [startup integration](../../src/cli/program/configuration.ts).
[^display]: [Shared schema](../../src/configuration-schema.mjs), [schema generator](../../scripts/generate-config-schema.mjs), [display paths](../../src/cli/path-utils.ts) and [benchmark report paths](../../src/cli/codex-bench/paths.ts).
[^paths]: [Configuration paths](../../src/cli/configuration/paths.ts) and [discovery environment](../guides/environment-variables.md#configuration-discovery).
[^color]: [Stream eligibility](../guides/cli-output-and-color.md#when-color-appears) and [color controls](../../src/cli/colors.ts).
[^counts]: [Workload arithmetic](../../src/cli/configuration/workload.ts) and [trial ordering](../../src/adapters/codex/benchmark/types.ts).
[^doctor]: [Configuration inspection](../guides/cli-configuration.md#inspect-and-override-settings) and [Doctor report](../../src/cli/doctor/configuration/report.ts).
[^layout]: [Doctor field layout](../../src/cli/doctor/configuration/output.ts) and [adaptive output checks](../../test/doctor/actions/configuration.unit.test.ts).
