---
title: "Codex Execution Configuration"
created-date: 2026-09-05
modified-date: 2026-12-16
status: completed
agent: codex
---

## Choose Model, Provider, Reasoning, And Speed

Interactive and [supported direct helpers](#command-scope) share `[cli]` defaults. Benchmarks share the provider, reasoning effort and session retention set in `[cli]`. Within each file, `[codex-bench]` can override each of these [shared preferences](cli-configuration.md#field-precedence-matrix). Scalar flags take priority. Benchmark model, speed and case flags [combine with Preset entries](codex-benchmark.md#combine-a-preset-with-flags) and replace the inherited comparison.

| Option                              | Without a flag or file setting                          | When supplied                          |
| ----------------------------------- | ------------------------------------- | -------------------------------------- |
| `--codex-model <model>`             | Inherit model selection from Codex    | Request the supplied model ID          |
| `--codex-provider <provider-id>`    | Inherit provider selection from Codex | Request the supplied provider ID       |
| `--codex-reasoning-effort <effort>` | Helpers request `low`. `codex-bench` inherits from Codex. | Request the supplied recognized effort |
| `--codex-speed <speed>`              | Inherit the configured speed           | Request `standard`, `fast`, or `ultrafast` |

Inheritance means the configuration loaded by the Codex process for this invocation. A selection in another terminal or desktop session is not automatically forwarded. Changing the model leaves the provider setting intact. Changing the provider leaves the model setting intact. These options do not rewrite configuration or enable a Codex workflow by themselves.

The helper default `low` overrides an inherited reasoning value; it is not a cap. Accepted efforts are `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, `ultra`, and `persistent`. Effort, speed and session retention accept mixed case without surrounding whitespace. `inherit` and `none` are not accepted effort options. Acceptance by this CLI does not establish support by the chosen model or provider.

Model and provider IDs are case-sensitive. The CLI trims surrounding whitespace and rejects empty IDs. On helper commands, each option may appear only once. For benchmark repetition rules, see [Command Scope](#command-scope). The CLI rejects invalid explicit values before running the command.

Speed selects the requested service tier. Use `standard` to override an inherited Fast or Ultrafast setting. Tier availability depends on the model, provider, and account or workspace. Reasoning effort is configured independently.

## Helper file settings

See [CLI configuration](cli-configuration.md) for file locations, supported keys and recovery.

Run `cdx-chores doctor config` to inspect the active files and the source of each preference. Explicit flags override the matching file settings. Use `--config ./alternative.toml` to supplement User and Project preferences, `--no-auto-config --config ./alternative.toml` to isolate that file or `--no-config` to skip file preferences. These switches leave Codex's own configuration in place.

Set shared helper defaults in `[cli]`. Direct helpers and aliases read only the options they support. Both `cdx-chores` and `cdx-chores interactive` use one set of helper preferences throughout the menu. The optional `[interactive]` section overrides individual keys. See [how Interactive inherits settings within and across files](cli-configuration.md#shared-and-interactive-helper-preferences). Settings never activate assistance or grant consent.

```toml
[cli]
codex-timeout = "60s"
session-retention = "archive"

[interactive]
codex-timeout = "2m"
session-retention = "keep"
```

Here direct helpers use 60 seconds and archive sessions. Interactive uses two minutes and keeps sessions. Only `[cli]` accepts `color-theme`, `no-color` and `path-style`. Benchmarks also archive sessions here. They ignore helper timeouts.

Former command sections such as `[rename.batch]` are rejected. Move only preferences you want to share into `[cli]`. For a choice specific to one command, pass its flag after the command name.

**Inspect unfamiliar projects before sending a request.** Project `[cli]` settings can affect supported direct helpers, Interactive and benchmarks. They can select a different provider or permanently delete newly created sessions and their descendants. Use `cdx-chores --no-config interactive` to bypass files or `cdx-chores interactive --session-retention keep` to override retention alone.

### Editor schema

The package includes a Draft 4 JSON Schema at `dist/schemas/cdx-chores.schema.json`. For offline use, associate that file with `cdx-chores.json`, `cdx-chores.jsonc` or `cdx-chores.toml` in your editor. You can also point to it from the configuration file. Adjust the relative path if the file is outside the project root.

For JSON and JSONC, use a root `$schema` string.

```json
{
  "$schema": "./node_modules/cdx-chores/dist/schemas/cdx-chores.schema.json",
  "cli": { "codex-speed": "standard", "no-color": false, "path-style": "relative" },
  "interactive": { "codex-speed": "fast" }
}
```

For TOML with Taplo, put the directive on the first line.

```toml
#:schema ./node_modules/cdx-chores/dist/schemas/cdx-chores.schema.json

[cli]
no-color = false
path-style = "relative"
codex-speed = "standard"

[interactive]
codex-speed = "fast"
```

For a public npm release that includes the schema, you can use `https://cdn.jsdelivr.net/npm/cdx-chores@<version>/dist/schemas/cdx-chores.schema.json` in place of the local path. Replace `<version>` with the exact installed release. The editor may fetch that URL. The CLI never opens or downloads the reference.

The CLI requires a nonblank string when JSON or JSONC includes `$schema`. It treats the TOML directive as a comment and rejects a quoted TOML `"$schema"` key. The schema checks one parsed file. Run `cdx-chores doctor config` to check duplicate keys, integer tokens for `runs`, the ten-minute timeout limit, precedence and the combined benchmark workload.

## Command Scope

| Command                                       | Requests controlled                                             |
| --------------------------------------------- | --------------------------------------------------------------- |
| `rename file`, `rename batch`, `batch-rename` | Enabled image/document analyzers, including batches and retries |
| `data query codex`                            | SQL drafting                                                    |
| `data stack`                                  | Existing `--codex-assist` requests, which require `--dry-run`   |
| `md pdf-profile codex`                        | Profile drafting                                                |
| `md pdf-template codex`                       | Template drafting and repair                                    |
| `md pdf-project codex`                        | Profile, template, and repair phases                            |
| `interactive`                                 | All Codex helper requests in that session                       |
| `codex-bench`                                 | Fresh benchmark warm-ups and measured trials                    |

Place execution options after the adopted command. Root and parent commands do not accept them. Direct `data query --codex-suggest-headers` and `data extract --codex-suggest-headers` / `--codex-suggest-shape` ignore all `[cli]` helper preferences, including timeout and retention. They inherit model and provider, request `low` effort, use the 30-second default and keep sessions. Direct `rename cleanup` and deterministic Markdown commands also do not expose these options.

`codex-bench` accepts repeated model and speed flags for a matrix, or repeated `--case MODEL=SPEED` entries for exact pairs. Provider and reasoning effort each take one value for the invocation. See [Codex Benchmark](codex-benchmark.md) for examples and how to read the results.

The PDF `--profile` option retains its rendering-profile meaning. There is no `--codex-profile`, `--codex-fast`, or `--oss` option in `cdx-chores`. Provider definitions and authentication are configured through Codex, rather than through provider URLs, credentials, or profile loaders in this tool.

The following examples use illustrative IDs. Replace them with selections supported by your Codex configuration and provider:

```sh
cdx-chores rename batch ./photos --codex --dry-run \
  --codex-model model-a --codex-provider company-proxy \
  --codex-reasoning-effort medium

cdx-chores data query codex ./sales.csv \
  --intent "Summarize sales by region" --print-sql \
  --codex-model model-a --codex-reasoning-effort high

cdx-chores md pdf-template codex ./report.md --dry-run \
  --intent "Compact report with clear headings" \
  --codex-provider company-proxy --codex-reasoning-effort medium
```

Interactive selections are validated at startup and retained through menu visits, requests, retries, repairs, and regeneration:

```sh
cdx-chores interactive --codex-model model-a \
  --codex-provider company-proxy --codex-reasoning-effort medium
```

Existing consent prompts still control whether Codex runs. A new session reads its own startup settings. Selections are not saved in generated profiles, templates, data plans, or recovery artifacts. Writing an already prepared result does not require a new Codex request merely because execution options are present.

## Retain Codex Sessions

When you select a Codex Helper, Interactive shows the mode and its source on stderr before separate request consent or execution. For example, `Codex session retention: archive (project)` shortens to `Retention: archive (project)` in a narrow terminal. Retries do not repeat the line. Direct helper commands keep their existing output.

Use `--session-retention keep|archive|delete` after an adopted command, including the explicit `interactive` command. The default, `keep`, leaves its sessions in active history. `archive` moves them out of active history and keeps their rollouts. `delete` permanently removes the sessions and any descendant threads. The policy applies to threads created by the command. One-shot helpers release a thread after capturing its result, and multi-turn helpers release it after its final use, including retries, repairs, and regeneration. Benchmark warm-ups and measured trials follow the same policy after the completed turn's rollout readback or its deadline.

Archive and delete use the selected Codex CLI's app-server. Archive is documented as of Codex CLI 0.61.0 and delete was introduced in 0.140.0. Both modes were verified with Codex 0.170.0, the benchmark's minimum verified version. [Retention version evidence](../researches/research-2026-11-18-codex-cli-benchmark.md#session-retention)

SDK helpers using `keep` open no app-server for retention. If archive, delete, or the subsequent shutdown fails, the helper writes a retention diagnostic to stderr and preserves its answer or original error. The benchmark records its own cleanup and shutdown failures in the report. [Benchmark failures and exit codes](codex-benchmark.md#failures-and-exit-codes)

## Failures And Manual Reruns

An unknown provider, rejected model or effort, missing authentication, or unsupported request capability surfaces through the workflow's existing error, warning, or report path. Existing partial results and deterministic fallback remain workflow-owned. The tool does not silently switch model, provider, or effort, and it does not retry with the effort override omitted. This applies equally to a rejected default `low` and a rejected explicit effort.

Existing workflow retries retain the same explicit selections. After inspecting the failure and confirming a supported combination, start a new invocation with that explicit selection. For example, if the first illustrative request fails because its selection is unsupported:

```sh
cdx-chores data query codex ./sales.csv \
  --intent "Summarize sales by region" --print-sql \
  --codex-model model-a --codex-provider company-proxy \
  --codex-reasoning-effort high
```

A manual rerun could use a combination you have confirmed is supported:

```sh
cdx-chores data query codex ./sales.csv \
  --intent "Summarize sales by region" --print-sql \
  --codex-model model-b --codex-provider company-proxy \
  --codex-reasoning-effort medium
```

Changing model or reasoning effort does not change timeout policy. See [Codex Timeouts, Retries, And Recovery](./codex-timeouts-retries-and-recovery.md) for per-attempt deadlines, rename retries, and repair/regeneration lifecycles.

## Inspect Configuration And Catalog Metadata

```sh
cdx-chores codex-info
cdx-chores codex-info --details
cdx-chores codex-info --json
cdx-chores codex-info models
cdx-chores codex-info models --details
cdx-chores codex-info models --json
cdx-chores codex-info providers
cdx-chores codex-info providers --details
cdx-chores codex-info providers --json
```

Put output options after the invoked command: use `codex-info models --json`, not `codex-info --json models`. `--details` and `--json` are mutually exclusive and are rejected together before discovery starts.

| View                   | Default human output                                                                              | Additional details                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `codex-info`           | Configured model/provider, helper reasoning default, catalog recommendation, coverage/scope notes | Configured reasoning effort and invocation context                                           |
| `codex-info models`    | Provider context, model IDs, reasoning efforts, advertised speed tiers, configured/recommended markers | Available descriptions, input modalities, catalog reasoning and tier defaults, and invocation context |
| `codex-info providers` | Configured provider, definition IDs, selection markers, coverage/scope notes                      | Available display names and invocation context                                               |

Invocation context includes the working directory, Codex home, home source, and Codex CLI version. Human output uses restrained headings and ID/selection emphasis on eligible terminals. `NO_COLOR` (including an empty value), `--no-color`, a saved `no-color = true`, disabled runtime color, and redirected stdout disable styling. JSON remains unstyled. See [CLI Output And Color](./cli-output-and-color.md) for the shared policy.

Discovery inherits `CODEX_HOME` dynamically for each invocation, as does helper execution. The CLI executable can be selected independently through `CDX_CHORES_CODEX_PATH`. See [Environment Variables](./environment-variables.md) for defaults, edge cases, authentication ownership, and examples. Configuration is resolved for the invocation's working directory; reports from different directories or environments can differ.

These commands inspect information without generating content or writing configuration. They accept no model/provider/reasoning selection overrides and do not supply settings to later helper requests. There is no Interactive entry or provider selection picker for discovery.

### Interpret The Results

Configured selection, catalog recommendation, and helper reasoning default are separate values. An unspecified configured model/provider is not inferred from the catalog. `[catalog recommended]` does not mean that model is configured. Unknown or absent reasoning metadata does not prove that reasoning is disabled or unsupported. The catalog can report efforts outside the helper CLI's accepted effort set.

Model results are Codex's picker-visible catalog metadata. Advertised tiers and catalog defaults describe the catalog. Provider acceptance requires a request through that provider. Changing provider selection can leave the catalog unchanged. A configured model absent from the catalog remains visible as an unlisted selection with unknown capabilities.

Provider results list configured definitions, sorted by case-sensitive ID, with only the exact configured selection marked. Current coverage is `configured-only`: built-in provider IDs are not enumerated. No configured selection causes no automatic choice, and an unlisted selection does not imply lack of support.

For example, a setup with built-in OpenAI plus definitions named `company-proxy` and `local-gateway` produces this plain output when the reported selection is `openai`:

```text
Codex providers

Configured provider: openai
Source: configured definitions only; built-ins not enumerated.
Credentials and request support are not verified.

company-proxy
local-gateway
Configured provider openai is unlisted; absence does not imply lack of support.
```

Selecting `company-proxy` instead changes the header and adds `[configured]` to that row. It does not add an OpenAI row. If all three IDs are returned as configured definitions, all three are listed. Provider discovery does not query each backend or associate a verified model list with each definition.

### Dependencies, Errors, And JSON

All views require Codex startup and a successful configuration read. Overview and model views also require every catalog page. Provider listing does not request the model catalog, so an unrelated catalog failure does not prevent it from succeeding. Discovery may contact Codex services for metadata; it is not guaranteed to work offline.

Discovery has a separate 30-second overall deadline covering startup and all required reads. It exposes no `--codex-timeout` flag. A required read or protocol failure exits nonzero with a sanitized error and no report on stdout; it does not emit partial JSON or a truncated catalog. A successful empty list is a valid result.

JSON uses `schemaVersion: 1` and curated fields for context, configured selection, helper default, provider coverage/definitions, and catalog metadata. In the providers view, model/catalog fields are `null` because they were not requested; an empty model array in other views means the requested catalog was successfully empty. Optional unavailable metadata uses `null`. Raw configuration, provider connection/authentication fields, and arbitrary configuration layers are excluded from output. External control characters are escaped while parsed JSON values are preserved.

## Related Guides

- [Codex Benchmark](codex-benchmark.md)
- [Environment Variables](./environment-variables.md)
- [Codex Timeouts, Retries, And Recovery](./codex-timeouts-retries-and-recovery.md)
- [CLI Output And Color](./cli-output-and-color.md)
- [Rename Scope And Codex Capability Guide](./rename-scope-and-codex-capability-guide.md)

## Related Research

- [Shared CLI settings for Codex benchmarks](../researches/research-2026-12-16-shared-benchmark-scalar-preferences.md)
