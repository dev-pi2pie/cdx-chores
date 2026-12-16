---
title: "Make the Markdown PDF profile collision test independent of directory order"
created-date: 2026-12-14
status: completed
agent: codex
---

## Change

The [late profile collision test](../../../test/markdown-pdf/actions/profile-codex/prepared.app.test.ts#L138) now sorts directory entries before comparing filenames. The assertion still rejects missing or unexpected files.

Review of 82 directory reads across 32 test files found no other assertions that relied on the order of multiple filenames.

## Verification

- Reproduced the original failure on Linux ARM64.
- Both focused tests and all 5,857 cases in `bun run test:all` passed on Linux ARM64 and macOS.
- Lint and formatting checks passed for the changed test.

## Review

The comparison accepts both filename orders and still requires the exact filenames. Application behavior is unchanged.
