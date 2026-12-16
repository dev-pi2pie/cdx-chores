---
title: "Stable release notes offline preview"
created-date: 2026-12-12
status: completed
agent: codex
---

Added `--offline` to the Bash stable release-notes generator and used it in the release policy preview example. Offline previews read the current checkout's Git history, use local PR references, and derive GitHub compare links from the checkout's origin. When the checkout has a recognized GitHub origin, an explicit repository must match it.

Online previews reuse PR and commit metadata, report progress on stderr, and allow up to eight seconds per request within a 60-second lookup budget. A request failure, rejected credentials, or a rate limit ends enrichment and leaves a usable preview from local data. Tagged release bodies still take precedence.

The stable notes step in CI now runs the generator with `--offline` and uses the fetched release range. The online preview accepts `GH_TOKEN` or `GITHUB_TOKEN`, with `GH_TOKEN` taking precedence when both have a value. [Release notes policy](../../../RELEASE_NOTES_POLICY.md) · [Release workflow](../../../.github/workflows/release.yml)

## Verification

- All nine existing release-tooling tests passed, including the six generator cases. Bash syntax, ShellCheck, lint, format, and whitespace checks passed.
- With 169 commits, mocked PR lookups made 169 requests instead of 338. A missing PR used a single commit metadata request to resolve the committer. Simulated rate limits and timeouts stopped enrichment after one request and kept diagnostics on stderr.
- Offline smoke checks used no curl calls. They covered the documented command, HTTPS and SSH origins, a subdirectory, a mismatched repository, a missing checkout, an absent origin, and a missing local range. The tagged invocation returned the exact committed release body.
- `actionlint` passed. A local replay of the stable CI step returned the exact tagged body and generated fallback Markdown with the expected compare link. Both runs wrote the workflow output with zero curl calls.

## 2026-12-12 follow-up

### Tagged overrides

The generator checks for the tagged path separately from reading its content. Offline checks with missing trees and missing blobs failed with diagnostics and no Markdown. An annotated tag returned the exact curated body from a subdirectory despite a worktree edit. Pre-tag previews and tags without an override still generated notes. Whitespace-only overrides still failed. [Tagged-tree history](2026-04-11-stable-release-notes-tagged-tree-fix.md)

### Merge references

The offline `v0.2.2..HEAD` preview recovered #101 and #102 once each under `### Changelog`, with the compare link last. A local replay of the stable CI step matched that preview and the exact `v0.2.2` body with zero curl calls. [Grouping history](2026-02-27-release-workflow-review-fixes.md)

Manual checks covered mixed and merge-only ranges, missing merge titles, duplicate PR numbers, and simulated GitHub success and denial. Merge references preserved existing attribution and stayed out of highlights. All nine existing release-tooling tests passed unchanged.

### Follow-up review

Independent re-review reproduced both original scenarios and confirmed both fixes with no remaining actionable regressions. Bash syntax, ShellCheck, workflow lint, repository lint, formatting, and whitespace checks passed.
