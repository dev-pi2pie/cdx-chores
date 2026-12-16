---
title: "Shared CLI settings for Codex benchmarks"
created-date: 2026-12-16
modified-date: 2026-12-16
status: completed
agent: codex
---

## Goal

Set the provider, reasoning effort and session retention once in `[cli]`. Interactive and benchmarks can override each setting independently. Benchmark models and speeds stay separate.

## Previous behavior

Before this change, the schema grouped these settings together. Interactive checked `[cli]` for missing values. Benchmarks checked only `[codex-bench]`. [Phase 1](../plans/jobs/2026-12-16-shared-benchmark-scalar-preferences.md#phase-1-shared-settings-and-validation) introduced shared lookup and validation. [Phase 2](../plans/jobs/2026-12-16-shared-benchmark-scalar-preferences.md#phase-2-benchmark-execution-and-doctor-reporting) made shared settings visible in Doctor and verified them against simulated benchmark requests.[^schema][^resolution][^tests]

At `5a799b5a` (`0.2.3-canary.7` in development), Doctor checked each file separately without starting Codex.[^doctor]

```sh
cdx-chores doctor config --no-auto-config --config sample.toml --json
```

| File contents | Observed result |
| --- | --- |
| `[cli]` sets `delete`, `gpt-6-luna` and `fast`. `[codex-bench]` lists the two cases below. | Helpers and Interactive use `delete`. Benchmarks default to `keep` for all eight trials. |
| Only `[cli]` sets `session-retention = "delete"`. | Doctor omits the benchmark section. |
| `[cli]` sets invalid retention. `[codex-bench]` sets `keep`. | Doctor exits with status 2. `[cli]` is invalid, Interactive is blocked and the benchmark is valid. |

## Settled Decisions

### Field precedence matrix

Read each cell from left to right **within one file**. The first section that defines the setting wins. A dash means the setting is unsupported. The direct helper column applies where the command accepts the option.[^guide]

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

Benchmark cases, models and speeds follow the existing rules for combining Presets with flags, replacing comparisons, handling conflicts and keeping duplicates in order. Codex supplies any missing model or speed. Helper settings never fill these gaps.[^comparison]

### File and section priority

For each shared setting, a command flag wins. Otherwise, check the named file (Explicit User, Explicit Project or Preset), then Project, then User. Check both sections in each file before moving on. Read each physical file once.[^priority]

Each row adds to the previous one.

| Setting added | Benchmark retention |
| --- | --- |
| User `[codex-bench]` sets `keep` | `keep` |
| Project `[cli]` sets `delete` | **`delete`** |
| Project `[codex-bench]` sets `archive` | `archive` |
| Command includes `--session-retention keep` | `keep` for this run |

Only explicit values are shared. By default, benchmarks keep sessions and let Codex choose the provider and reasoning effort. Helpers default to `low` effort. Setting `codex-reasoning-effort = "low"` in `[cli]` applies it to both unless overridden.

### Same-file example

Assume one file and no flags. Doctor does not check whether these models or the provider are available.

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

| Setting | Direct helpers | Interactive | Codex Bench |
| --- | --- | --- | --- |
| Model and speed | `gpt-6-luna` at `fast` | `gpt-6-luna` at `fast` | Both listed cases |
| Provider | `openai` | `openai` | `openai` |
| Reasoning effort | `low` | `medium` | `high` |
| Timeout | `30s` | `30s` | — |
| Session retention | `delete` | `keep` | `delete` |
| Measured runs per pair | — | — | 3 |

**This example selects permanent deletion for all eight scheduled trials**, including two warm-ups and six measured trials. All eight sessions are deleted only if each trial creates a fresh thread, the benchmark receives a matching `turn/completed` event for each thread and turn, and every deletion succeeds. To keep benchmark sessions without changing helper settings, add `session-retention = "keep"` under `[codex-bench]`.[^retention]

### Which commands are affected by errors

Add the diagnostic scope `shared` for invalid `codex-provider`, `codex-reasoning-effort` or `session-retention` values in `[cli]`. These errors affect benchmarks as well as helpers. Unrelated commands can still run. The same keys in `[interactive]` or `[codex-bench]` affect only that command.[^validation]

| Invalid setting or file | Issue scope | Commands blocked |
| --- | --- | --- |
| Unreadable file or invalid file syntax | `file` | All commands that load the file |
| Invalid display setting or unknown key in `[cli]` | `global` | All commands that load the file |
| `[cli]` provider, reasoning effort or retention | `shared` | Supported direct helpers, Interactive and Codex Bench |
| `[cli]` model, speed or timeout | `helper` | Supported direct helpers and Interactive |
| `[interactive]` setting | `command` | Interactive only |
| `[codex-bench]` setting | `command` | Codex Bench only |

Validate every loaded file, even if a flag or another file overrides the value. Doctor still inspects blocked configurations and reports each error once at its source. It marks sections with their own errors `invalid` and other affected sections `blocked`. Keep valid display settings available unless a `file` or `global` error prevents it.

For example, if `[cli]` sets invalid retention and `[codex-bench]` sets `keep`, Doctor reports one `shared` issue in `[cli]`. Both Interactive and the benchmark are `blocked`. The benchmark override cannot repair the file.

## Implementation

Resolution and validation use the schema’s `sharedExecution` keys. The resolver checks each file before applying defaults. Reusing the final `[cli]` settings would ignore file priority and copy helper defaults. Syntax, flag scope and comparison rules are unchanged.[^schema][^resolution]

### How Doctor reports settings

Doctor shows `[codex-bench]` in text and JSON if a file declares it or sets a shared `[cli]` key, even if that key is invalid. Otherwise, Doctor hides it. With only valid shared retention, Doctor shows one inherited pair, one warm-up and three measured trials.[^doctor]

When you load the example as a Preset, Doctor reports `source: "explicit"` for both settings below.

| Benchmark setting | Doctor text | JSON `sourceSection` |
| --- | --- | --- |
| Session retention | `delete (preset [cli])` | `"cli"` |
| Reasoning effort | `high (preset [codex-bench])` | `"codex-bench"` |

Use `inherited` only when Codex supplies the value. Standalone `doctor config` shows file settings and defaults. Benchmark flags apply at run time.

## Compatibility and migration

In `0.2.3-canary.7`, settings that earlier canary users intended only for helpers could send benchmark prompts to a different provider, change timings or permanently delete new sessions.

Run `doctor config` before benchmarking. Override shared settings in the highest-priority file or use flags such as `--session-retention keep`. To let Codex choose the provider or effort, omit that key from `[cli]` and `[codex-bench]` in every loaded file.

Consumers of `doctor config --json` should accept `shared` in `configuration.issues[].scope`. The three shared `[cli]` keys previously reported `helper` for invalid values. The existing discovery fields `state: "shared"` and `sharedWith` still describe selections that refer to the same file.

See the [field precedence matrix](../guides/cli-configuration.md#field-precedence-matrix), [canary migration note](../guides/cli-configuration.md#migrating-to-023-canary7) and [isolated Preset example](../guides/codex-benchmark.md#isolate-a-benchmark-preset). Stable release notes and publishing are separate work.[^guide][^comparison]

### Keep helper settings and let Codex choose benchmark defaults

To keep existing User and Project files unchanged, save the comparison in a separate `benchmark.toml`. This Preset keeps the same two cases and run count as the [same-file example](#same-file-example). It omits provider and reasoning effort so Codex can choose both.

```toml
[codex-bench]
case = ["gpt-6-luna=fast", "gpt-6.2-sol=ultrafast"]
runs = 3
session-retention = "keep"
```

Inspect the Preset first. Use the same selectors when running the benchmark.

```sh
cdx-chores doctor config --no-auto-config --config benchmark.toml
cdx-chores codex-bench --no-auto-config --config benchmark.toml
```

`--config` alone still loads automatic preferences. Adding `--no-auto-config` skips **all** User and Project settings for that invocation, including display preferences. Codex's own configuration still applies.[^isolation]

## Verification Scenarios

The [implementation record](../plans/jobs/2026-12-16-shared-benchmark-scalar-preferences.md#final-outcome) links the completed plan and summarizes the source, package and review evidence for these scenarios.

- Recheck the three original examples in Doctor text and JSON. Verify visible sections, status, workload and sources. An explicit `keep` must show its file source even though it matches the default.
- Let the named file, Project and User each supply one shared setting. Check that `--no-auto-config` isolates the named file, `--no-config` skips all files and scalar flags win on either side of `--config`.
- Compare the benchmark-only Preset with and without automatic files that set provider and effort in `[cli]`. Only the isolated run should leave both to Codex. Both runs should keep the same comparison, run count and explicit `keep` policy.
- In simulated benchmarks, verify that warm-ups and measured trials use the Preset’s `[cli]` provider and `archive` policy in combined and isolated modes. Check the requested effort too. Test deletion only with synthetic sessions.[^tests]
- With shared `delete` selected, verify eight deletions for eight confirmed synthetic sessions when cleanup succeeds. Verify that unconfirmed completion skips deletion and a rejected deletion reports failure.[^retention]
- For each shared key, check that an invalid `[cli]` value produces one `shared` issue in Doctor text and JSON and blocks benchmark startup even with a valid override. Repeat in each command section and expect `command` scope. A `helper` error must still allow benchmarks to run with valid shared settings.
- Set a helper model and speed. Test benchmark cases, model-only lists and speed-only lists. Check pair order, counts, conflicts and which values Codex supplies. Confirm that helpers and Interactive ignore benchmark overrides.

## Related Plans

- [Shared CLI settings for Codex benchmarks](../plans/plan-2026-12-16-shared-benchmark-scalar-preferences.md) covers implementation and verification for this change.
  - The [implementation record](../plans/jobs/2026-12-16-shared-benchmark-scalar-preferences.md) lists checks and findings by phase.
- [Unified CLI configuration](../plans/plan-2026-12-13-unified-cli-configuration.md) established the original separation of helper and benchmark settings.
- [CLI configuration behavior refinement](../plans/plan-2026-12-15-cli-configuration-behavior-refinement.md) established the current file selection and Preset rules.

## References

[^schema]: [Shared configuration definitions](../../src/configuration-schema.mjs).
[^resolution]: [Preference resolution](../../src/cli/configuration/resolution.ts) and [command startup](../../src/cli/program/configuration.ts).
[^tests]: [Simulated benchmark configuration tests](../../test/codex-benchmark/benchmark-configuration.app.test.ts).
[^doctor]: [Doctor configuration report](../../src/cli/doctor/configuration/report.ts) and [text rendering](../../src/cli/doctor/configuration/render.ts).
[^guide]: [Supported settings](../guides/cli-configuration.md#supported-settings) and [Codex execution configuration](../guides/codex-execution-configuration.md).
[^comparison]: [Benchmark comparison rules](../guides/codex-benchmark.md#configure-a-comparison) and [comparison resolver](../../src/cli/configuration/comparison.ts).
[^priority]: [Sources and priority](research-2026-12-14-cli-configuration-behavior-refinement.md#sources-and-priority).
[^validation]: [File validation](../../src/cli/configuration/validation.ts) and [configuration troubleshooting](../guides/cli-configuration.md#troubleshooting).
[^retention]: [Benchmark session retention](../guides/codex-benchmark.md#manage-benchmark-sessions) and [cleanup outcomes](../../src/adapters/codex/session-retention.ts).
[^isolation]: [Configuration selectors](../guides/cli-configuration.md#inspect-and-override-settings).
