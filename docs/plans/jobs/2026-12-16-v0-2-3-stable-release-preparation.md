---
title: "v0.2.3 Stable Release Preparation"
created-date: 2026-12-16
status: completed
agent: codex
---

## Scope

Prepare the [v0.2.3 release notes](../../../CHANGELOGS/v0.2.3.md) and align current version references under the [stable release policy](../../../RELEASE_NOTES_POLICY.md).

## Evidence and Changes

- Ran the hybrid offline preview for `v0.2.2..8ed5ce3e43582340565ed379d0c1f01ef6bdb8af` with `v0.2.3` as the intended tag. Checked PRs #101 through #107 against merge history. Both author emails appeared before this range under the same maintainer name, so the optional contributor section was omitted.
- Distinguished the new Node.js requirements from [configuration changes between canaries](../../guides/cli-configuration.md#migration-notes). Updated the [README](../../../README.md) and [integration guide](../../guides/cli-action-tool-integration-guide.md) to identify the locked Codex SDK `0.178.0` baseline with stable `v0.2.3`. Preserved historical migration references.
- Traced [issue #100](https://github.com/dev-pi2pie/cdx-chores/issues/100) to `f3d5ad6e` in [PR #101](https://github.com/dev-pi2pie/cdx-chores/pull/101). Compact reports subsequently dropped the footer in `6427ff3a`. Both terminal modes retain requested speed and omit the unknown-speed message.

## Validation and Outcome

- The Node.js build, built CLI version `0.2.3` and ESM and CommonJS imports passed. The build reported a TypeScript 7 generator deprecation warning.
- All 40 focused tests passed across stable release notes, embedded version sync, benchmark presentation and Markdown PDF rendering diagnostics. Benchmark coverage included both report modes with `--case` and `--codex-speed`. The full application suite was not run.
- Verified the release structure, compare URL, seven PR references, SDK wording and 13 local link targets including version-pinned guide anchors. Both new files passed Oxfmt and the tracked edits passed `git diff --check`. Documentation review identified an incorrect footer-removal commit reference, corrected above.

Documentation preparation is complete. Include the release notes in the tagged tree and reference [issue #100](https://github.com/dev-pi2pie/cdx-chores/issues/100) in the stable release PR. Tagging and publication remain pending.
