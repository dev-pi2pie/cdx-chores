---
title: "CLI configuration behavior refinement implementation"
created-date: 2026-12-15
modified-date: 2026-12-15
status: in-progress
agent: codex
---

## Scope

Track the [implementation plan](../plan-2026-12-15-cli-configuration-behavior-refinement.md) against the [settled configuration behavior](../../researches/research-2026-12-14-cli-configuration-behavior-refinement.md#settled-decisions). Each phase records the tested revision and review range separately from later checklist updates.

## Baseline

At `060cb22f`, `bun test ./test/cli-foundations/configuration/argv.unit.test.ts` passed 2 cases. The focused application run passed 31 cases across startup, Doctor configuration, palette routing, root UX, benchmark configuration and benchmark validation. Run these six `.app.test.ts` files with `bun test` and `--path-ignore-patterns '**/fixtures/**'`. The benchmark fixture launcher requires process observation.

`bunx tsc --noEmit` reported five existing errors in an ignored benchmark script under `examples/playground/tmp_md_pdf/`. The same check passed with a temporary project extending the repository configuration and excluding that scratch directory and `node_modules`.

## Phase 1. Global option parsing and selector resolution

[Argument normalization](../../../src/cli/program/argv.ts) resolves all eight selector combinations before discovery. It rejects duplicate logical options, including aliases, and checks Doctor placement after extracting globals. It preserves local values, the positional tail and the insertion point of the named file among repeatable benchmark arguments. [Startup](../../../src/command.ts) applies runtime display defaults separately from explicit CLI options.

At this internal checkpoint, the parser selects `combined` for `--config FILE` alone. Startup still passes `explicit` to the existing loader, so only the named file loads and Doctor reports `explicit`. Phase 2 will connect combined discovery. Phase 3 will use the preserved position for Preset composition.

### Verification

At `487be14e`, `bun run test:unit` passed 2,843 cases and `bun run test:integration:app` passed 2,889 cases with no failures or skips. `bun run lint`, `bun run format:check`, the scoped type check and `git diff --check 060cb22f..487be14e` passed. The unrestricted type check reproduced only the five baseline errors.

- [Parser tests](../../../test/cli-foundations/configuration/argv.unit.test.ts) cover selector order, omitted display overrides, local values and the exact arguments on either side of the selector for repeated cases and both matrix axes.
- [Doctor tests](../../../test/doctor/commands/configuration.app.test.ts) cover all five documented placements and verify that help, version and rejected invocations skip loading. A separate check varied selector and display positions around `doctor config --json`. All 192 valid combinations loaded once and all 128 conflicting or repeated combinations exited with status 2 before loading.
- [Local value tests](../../../test/cli-foundations/color/palette-routing.app.test.ts) confirm that both disabling selectors can be literal text. The [simulated benchmark](../../../test/codex-benchmark/benchmark-configuration.app.test.ts) retained the file's session policy and honored `--runs 1` on either side of the selector. Moving `--runs` before the command failed before benchmark startup.

### Review

The implementation review and independent review of `060cb22f..487be14e` found no actionable issues. The coverage and maintainability reviews reached the same conclusion. The subsequent checklist and evidence update changes documentation only.
