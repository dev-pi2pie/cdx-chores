---
title: "Keep GitHub tokens out of release-note command arguments"
created-date: 2026-11-22
modified-date: 2026-12-12
status: completed
agent: codex
---

## Change

The stable release-notes generator passed its GitHub bearer token in a `curl` argument during API lookups. It now sends the authorization header through stdin. Authenticated requests retain `GH_TOKEN` precedence and the `GITHUB_TOKEN` fallback. Requests with neither token remain unauthenticated. A token containing a line break skips API enrichment and uses the existing release-note fallback. [Release notes generator](../../../scripts/generate-stable-release-notes.sh)

## CI Flow

At the time of this change, the stable notes step supplied `GH_TOKEN` in the notes job, which had read permissions for repository contents and pull requests. A tagged changelog override returned before API enrichment. On the generated-notes path, the script read the same environment variable and kept the header out of `curl` arguments. Prerelease notes used `git-cliff`. The release job received the selected note body and published it separately. [Release workflow](../../../.github/workflows/release.yml)

## Verification

- `bash -n scripts/generate-stable-release-notes.sh` passed.
- All nine release-tooling application tests passed. The existing PR-title test uses a synthetic token and a `curl` stub to verify that the authorization header arrives through stdin and the token stays out of command arguments. [Stable notes tests](../../../test/release-tooling/stable-notes.app.test.ts)
- `bun run lint` and `git diff --check` passed. CI routing was reviewed from the workflow source.

## 2026-12-12 follow-up

The stable notes step now runs in offline mode and uses the Git history already fetched by CI. The generator still accepts either token variable when online enrichment is requested, with `GH_TOKEN` taking precedence. [Offline preview and CI job record](2026-12-12-stable-release-notes-offline-preview.md)
