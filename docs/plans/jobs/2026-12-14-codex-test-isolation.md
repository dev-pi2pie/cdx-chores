---
title: "Standalone Codex test isolation"
created-date: 2026-12-14
status: in-progress
agent: codex
---

## Scope

Extend the [Codex integration checks](2026-12-13-codex-integration-test-consolidation.md) to cover independent test and fixture launches. Preserve synthetic responses, discovery behavior and the installed CLI's loopback provider. Production commands are unchanged.

## Checklist

- [x] Guard benchmark drivers before starting either a synthetic server or a loopback request.
- [x] Isolate SDK execution and discovery probes, including intentional Codex home variations.
- [ ] Migrate data and Markdown PDF command tests to isolated synthetic execution.
- [ ] Verify focused runs, the managed suites and cleanup against the [testing guide](../../guides/testing.md#codex-test-isolation).
- [ ] Review the implementation range and resolve findings.
