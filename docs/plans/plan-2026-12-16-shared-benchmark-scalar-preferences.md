---
title: "Shared CLI settings for Codex benchmarks"
created-date: 2026-12-16
modified-date: 2026-12-16
status: draft
agent: codex
---

## Outcome and scope

Let users set provider, reasoning effort and session retention once in `[cli]` and override each in `[codex-bench]`. Before running a benchmark, users can check which settings apply and where they came from in `doctor config`.

Target `0.2.3-canary.7`. Keep the existing file discovery, configuration syntax, nine benchmark keys, comparison rules and consent requirements. Stable release notes and publishing are separate work.

## Related Research

- [Shared CLI settings for Codex benchmarks](../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md) defines the [field precedence matrix](../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md#field-precedence-matrix-proposed), [error scopes](../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md#which-commands-are-affected-by-errors) and [verification scenarios](../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md#verification-scenarios).

## Implementation principles

- Use one configuration snapshot per invocation for execution and Doctor. Preserve the source of each value. Apply benchmark flags only to benchmark invocations.
- Test each rule in the phase that changes it. Run focused checks and the [affected managed suites](../guides/testing.md#focused-local-testing) before each phase review. Ship the three phases together.
- Follow [Codex test isolation](../guides/testing.md#codex-test-isolation) from the first focused run. Use temporary homes and the guarded simulated app-server for benchmark tests. Test deletion only on synthetic sessions. Use the loopback provider for installed Codex checks. Never use personal sessions or send prompts to a live provider.

## Unified job record

At implementation start, mark the plan `active` and link one `in-progress` [job record](../../DOCUMENTATION_POLICY.md#job-records) for all phases. Capture the starting revision, [original Doctor results](../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md#current-behavior) and existing failures.

For each phase, record changes, tested revision, commands, results, limitations and findings. Review the exact `base..tip` range using eight-character commit IDs before checking off outcomes. If fixes move the tip, rerun affected checks and review the widened range. Distinguish later evidence updates from the tested revision.

## Phase 1. Shared settings and validation

Use the [schema's common keys](../../src/configuration-schema.mjs) in [preference resolution](../../src/cli/configuration/resolution.ts) and [validation](../../src/cli/configuration/validation.ts). Share only `codex-provider`, `codex-reasoning-effort` and `session-retention`. Resolve explicit values before applying defaults.

- [ ] For each key, check the command flag, named file, Project and User in that order. Within each file check `[codex-bench]` before `[cli]`. Verify the [retention example](../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md#file-and-section-priority) and a case where each file supplies a different key. Preserve the winning file and section even when values match.
- [ ] Without explicit values, keep benchmark sessions and leave provider and effort to Codex. An explicit `low` in `[cli]` applies to benchmarks. The helper default of `low` stays with helpers.
- [ ] Give invalid values for all three keys in `[cli]` the `shared` scope. At [startup](../../src/cli/program/configuration.ts), block supported direct helpers, Interactive and benchmarks even with valid overrides. Unrelated commands retain valid display settings.
- [ ] Keep invalid helper model, speed and timeout settings under `helper`. A benchmark can still use valid shared values from that file. Errors in `[interactive]` or `[codex-bench]` affect only that command. Preserve existing `file` and `global` errors.
- [ ] Update both affected [benchmark configuration tests](../../test/codex-benchmark/benchmark-configuration.app.test.ts) with the resolver change. In combined and isolated modes, expect provider `helper` and retention `archive` in the report, two thread starts using `helper`, two archives and no deletions. In the Doctor trial-count cases, expect `helper-provider`, `high` effort and `archive`. Preserve workload, missing-axis and duplicate-order assertions.

## Phase 2. Benchmark execution and Doctor reporting

Recheck the original examples in [Doctor text and JSON](../../test/doctor/commands/configuration.app.test.ts). For comparisons with [simulated requests](../../test/codex-benchmark/benchmark-configuration.app.test.ts), give Doctor and the benchmark the same files using the [fixture's supported pairs](../../test/codex-benchmark/fixtures/benchmark-app-server.mjs) `model-b=fast` and `model-a=ultrafast`. Check provider in `model/list` and `thread/start`, effort in `turn/start` and retention for warm-ups and measured trials.

- [ ] Show `[codex-bench]` when a file declares it, even empty, or sets a shared `[cli]` key, even invalid. Otherwise hide it. With only valid shared retention, expect one inherited pair, one warm-up and three measured trials.
- [ ] Recheck the original two-case Preset for `delete (preset [cli])` and inherited effort. The [same-file example](../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md#same-file-example) overrides effort with `high (preset [codex-bench])`. Verify `source: "explicit"` and the correct `sourceSection` for each file value. Distinguish explicit `keep` from the default.
- [ ] Match Doctor's estimate to two warm-ups and six measured trials. With shared `delete`, verify one deletion per fresh session when all eight receive matching `turn/completed` events and cleanup succeeds. An override of `keep` prevents archive and deletion requests. Verify [cleanup safeguards](../guides/codex-benchmark.md#manage-benchmark-sessions) separately. Unconfirmed completion reports `skipped` without requesting deletion. A rejected deletion reports `failed` and preserves the trial report.
- [ ] Compare the [benchmark-only Preset](../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md#keep-helper-settings-and-let-codex-choose-benchmark-defaults) with and without `--no-auto-config`. Only combined loading sends the automatic `[cli]` provider and effort. Both runs keep the same pairs, three measured runs per pair and explicit `keep`.
- [ ] Check automatic loading, file bypass with `--no-config` and scalar flags on either side of `--config`. Benchmark overrides leave [direct helpers and both Interactive entry points](../../test/cli-foundations/configuration/helper-execution.app.test.ts) unchanged.
- [ ] Test cases, model-only lists and speed-only lists with a helper model and speed set. Codex still supplies missing axes. Preserve [ordering, duplicates, replacement and conflicts](../../test/codex-benchmark/benchmark-composition.app.test.ts).
- [ ] For each invalid shared key, expect one `shared` issue at its source, `[cli]` invalid and both dependent sections blocked unless independently invalid. Verify `command` scope for the same keys in each command section. Even with a valid override, shared errors give exit status 2 in `doctor config` and the benchmark, with no Codex startup.
- [ ] Verify [narrow output](../../test/doctor/actions/configuration.unit.test.ts), consistent issue counts across Doctor views and unchanged `state` and `sharedWith` discovery fields. Interactive Configuration keeps the startup snapshot after a file changes. Configuration inspection never starts Codex.

## Phase 3. Documentation, migration and final verification

- [ ] Add the precedence matrix and worked example beside the [supported settings table](../guides/cli-configuration.md#supported-settings). Append a canary migration note explaining how Project `[cli]` can override User `[codex-bench]`, change provider or timing, or request permanent deletion. Cover Doctor visibility and the new `shared` value in `configuration.issues[].scope`.
- [ ] Show `--session-retention keep` for one run and distinguish the selected policy from cleanup outcomes. Use `--no-auto-config --config benchmark.toml` for both Doctor and the benchmark to leave provider and effort to Codex. Explain that isolation skips automatic display settings too.
- [ ] Align the [README](../../README.md), [execution guide](../guides/codex-execution-configuration.md), [benchmark guide](../guides/codex-benchmark.md), [editor schema descriptions](../../scripts/generate-config-schema.mjs) and [test catalog](../references/test-suite-case-matrices.md#cli-configuration). Keep accepted schema keys and values unchanged.
- [ ] Run `bun run lint`, `bun run format:check`, `bunx tsc --noEmit`, `bun run build` and `bun run test:all`. Follow the [built-package checks](../guides/testing.md#source-checks-and-built-package-verification) on supported Node.js versions. Compare TOML, JSONC and JSON in both Doctor formats and run the packaged benchmark against the simulated server. Record versions, coverage gaps and separate results for simulated and installed Codex checks.
- [ ] Review the full implementation range, examples, links and metadata. Link final evidence from the research and reconcile tested revisions, review ranges and checklists before closing each document under the [documentation policy](../../DOCUMENTATION_POLICY.md).
