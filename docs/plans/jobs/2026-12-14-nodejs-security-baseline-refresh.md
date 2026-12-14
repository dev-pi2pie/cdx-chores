---
title: "Node.js security baseline refresh"
created-date: 2026-12-14
status: completed
agent: codex
---

## Runtime baseline

The [December 9, 2026 Node.js security releases](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases) fixed high-severity vulnerabilities on all three supported lines. The [package](../../../package.json) now requires those releases or later within the supported ranges. Users on earlier versions need to upgrade Node.js.

| Runtime | Previous | Updated |
| --- | --- | --- |
| Node.js 22.x minimum | 22.23.5 | 22.24.0 |
| Node.js 24.x minimum | 24.15.0 | 24.24.0 |
| Node.js 26 and later | `>=26.0.0` | `>=26.15.0` |
| [npm](../../../.github/workflows/publish-npm-packages.yml) and [GitHub Packages](../../../.github/workflows/publish-github-packages.yml) builds | 24.22.3 | 24.24.0 |

The [DOCX package check](../../../scripts/docx-candidate/package-check.mjs) and [video smoke check](../../../scripts/spikes/video-frames-built-cli-smoke.ts) target the new Node.js 22 minimum. The [testing guide](../../guides/testing.md#platform-requirements-and-verification-coverage) documents the supported versions and publishing pins.

## Verification

- The Application and Codex [preflight checks](../../../scripts/testing/execution/prerequisite-probe.ts) accepted or rejected all 13 simulated Node.js versions as expected, including the three new minimums and the exclusions of Node.js 23 and 25.
- On macOS, Node.js 22.24.0, 24.24.0 and 26.15.0 passed ESM and CommonJS imports, CLI version and help, and text and JSON configuration reports for an isolated project. All three satisfied the 67 installed dependency declarations with Node.js constraints.
- The build passed with Node.js 24.24.0 and Bun 1.4.5. An offline npm tarball contained the updated engine range and all three entry points. Both workflows parsed successfully. Only their Node.js pins changed. Package dependencies and `bun.lock` were unchanged.
- All 2,842 Unit and 2,880 Application tests passed. Lint, formatting and type checks for 1,552 tracked TypeScript files passed. The unrestricted type check reported the same five errors in an ignored playground script with both the original sources at `3df468a7` and the updated sources.

The manual DOCX and video checks were verified for version alignment only. No package was published.

## Review

Both reviews of the working tree against `3df468a7` found no actionable issues.
