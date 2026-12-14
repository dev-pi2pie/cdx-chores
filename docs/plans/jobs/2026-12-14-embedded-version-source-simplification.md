---
title: "Use the package version as the sole embedded version source"
created-date: 2026-12-14
status: completed
agent: codex
---

## Design decision

Local and published builds should report the same version for the same package. The [version generator](../../../scripts/generate-embedded-version.mjs) now embeds only the `version` field from [package.json](../../../package.json). The separate Git tag served only to construct a documentation URL and tied CLI help to repository tag naming.

[Root help](../../../src/command.ts) directs users to `cdx-chores doctor config` for local inspection. The [README](../../../README.md) links to the [configuration guide](../../guides/cli-configuration.md).

## Publishing

The [npm](../../../.github/workflows/publish-npm-packages.yml) and [GitHub Packages](../../../.github/workflows/publish-github-packages.yml) workflows no longer pass a tag to the build. The npm workflow still checks that the tag matches the package version after removing an optional `v` prefix. The GitHub Packages workflow keeps its existing tag rules.

## Verification

- All 97 focused tests passed, including [version synchronization and build order](../../../test/release-tooling/version-sync.app.test.ts), release tooling, root help and Doctor. Lint, formatting and type checking of 1,552 tracked TypeScript files passed. The unrestricted check reported five existing errors in an ignored playground script.
- A normal build and a build with a conflicting release tag produced identical CLI bytes. Repeated generation left the embedded file and its modification time unchanged. The CLI and Doctor both reported `0.2.3-canary.4`.
- An offline package check confirmed the CLI, both module formats and the editor schema. Comparing the parsed workflows against `9c610dac` confirmed that only the build environment changed. No package was published.

## Review

Both reviews of the working tree against `9c610dac` found no actionable issues.
