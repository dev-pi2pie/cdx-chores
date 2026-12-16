---
title: "Shared CLI settings for Codex benchmarks"
created-date: 2026-12-16
status: draft
agent: codex
---

## Goal

Set the provider, reasoning effort and session retention once in `[cli]`. Interactive and benchmarks can override each setting independently. Benchmark models and speeds stay separate.

## Current behavior

The schema groups these three settings as `common`. Interactive checks `[cli]` for missing values. Benchmarks currently check only `[codex-bench]`, as the tests confirm.[^schema][^resolution][^tests]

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

### Field precedence matrix (proposed)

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

| Proposed setting | Direct helpers | Interactive | Codex Bench |
| --- | --- | --- | --- |
| Model and speed | `gpt-6-luna` at `fast` | `gpt-6-luna` at `fast` | Both listed cases |
| Provider | `openai` | `openai` | `openai` |
| Reasoning effort | `low` | `medium` | `high` |
| Timeout | `30s` | `30s` | — |
| Session retention | `delete` | `keep` | `delete` |
| Measured runs per pair | — | — | 3 |

**This example would permanently delete all eight new benchmark sessions**, including two warm-ups and six measured trials. To keep them without changing helper settings, add `session-retention = "keep"` under `[codex-bench]`.

## Implementation Direction

Use the schema’s `common` keys for lookup and validation. Check each file before applying defaults. Reusing the final `[cli]` settings would ignore file priority and copy helper defaults. Keep the existing syntax, flag scope and comparison rules.[^schema][^resolution]

### How Doctor reports settings

Show `[codex-bench]` in text and JSON if a file declares it or sets a shared `[cli]` key, even if that key is invalid. Otherwise, hide it. With only a valid `[cli]` retention setting, show one inherited pair, one warm-up and three measured trials.[^doctor]

When you load the example as a Preset, Doctor reports `source: "explicit"` for both settings below.

| Benchmark setting | Doctor text | JSON `sourceSection` |
| --- | --- | --- |
| Session retention | `delete (preset [cli])` | `"cli"` |
| Reasoning effort | `high (preset [codex-bench])` | `"codex-bench"` |

Use `inherited` only when Codex supplies the value. Standalone `doctor config` shows file settings and defaults. Benchmark flags apply at run time.

### Which commands are affected by errors

Validate every loaded file, even if a flag or another file overrides it. Report each error once at its source. Doctor and command startup follow the same rules.[^validation]

| Invalid setting | Direct helpers | Interactive | Codex Bench |
| --- | --- | --- | --- |
| `[cli]` provider, reasoning effort or retention | Blocked | Blocked | Blocked |
| `[cli]` model, speed or timeout | Blocked | Blocked | Unaffected |
| `[interactive]` setting | Unaffected | Blocked | Unaffected |
| `[codex-bench]` setting | Unaffected | Unaffected | Blocked |

Doctor marks sections with errors `invalid` and other sections that depend on them `blocked`. Unrelated commands keep valid display settings. File-wide and global errors still affect all commands.

## Compatibility and migration

Test this change in `0.2.3-canary.7` before releasing `0.2.3`. Settings that earlier canary users intended only for helpers could send benchmark prompts to a different provider, change timings or permanently delete new sessions.

Run `doctor config` before benchmarking. Override shared settings in the highest-priority file or use flags such as `--session-retention keep`. To let Codex choose the provider or effort, omit that key from `[cli]` and `[codex-bench]` in every loaded file.

When this ships, add the matrix and example beside the CLI guide’s supported settings table. Append a canary migration note and update the README, execution guide and benchmark guide. Cover shared defaults in the stable release notes.[^guide][^comparison]

## Verification Scenarios

- Recheck the three original examples in Doctor text and JSON. Verify visible sections, status, workload and sources. An explicit `keep` must show its file source even though it matches the default.
- Let the named file, Project and User each supply one shared setting. Check that `--no-auto-config` isolates the named file, `--no-config` skips all files and scalar flags win on either side of `--config`.
- In simulated benchmarks, verify that warm-ups and measured trials use the Preset’s `[cli]` provider and `archive` policy in combined and isolated modes. Check the requested effort too. Test deletion only with synthetic sessions.[^tests]
- Verify that an invalid shared value blocks benchmarks even with a valid override. A helper-only error must still allow benchmarks to run with valid shared settings.
- Set a helper model and speed. Test benchmark cases, model-only lists and speed-only lists. Check pair order, counts, conflicts and which values Codex supplies. Confirm that helpers and Interactive ignore benchmark overrides.

## Related Plans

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
