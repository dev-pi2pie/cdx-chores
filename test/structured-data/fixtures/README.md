# Structured data test inputs

Use the following test data offline. The MIT notices accompany each corpus. No upstream parser or executable is included.

| Inventory            | Revision                                                                                                     | Selection                                                                                                                                                                             | Notice              |
| -------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| [json.tsv](json.tsv) | [JSONTestSuite 1ef36fa0](https://github.com/nst/JSONTestSuite/tree/1ef36fa01286573e846ac449e8683f8833c5b26a) | 318 files under `test_parsing/`                                                                                                                                                       | [MIT](json-LICENSE) |
| [toml.tsv](toml.tsv) | [toml-test v2.2.0](https://github.com/toml-lang/toml-test/tree/ce08da1ddb075d1c7596d663c7fcba9a2ae02c5c)     | 895 files from the [TOML 1.1.0 manifest](https://github.com/toml-lang/toml-test/blob/ce08da1ddb075d1c7596d663c7fcba9a2ae02c5c/tests/files-toml-1.1.0), including 214 expected results | [MIT](toml-LICENSE) |

The [inventory checksums](../fixtures.ts) cover every path, encoded file and row in order. Each row also carries the checksum of the original bytes so decoding errors can be traced to a specific fixture.

## Refresh an inventory

1. Review the upstream revision, selection and redistribution terms. Update the source links, counts and notices as needed.
2. Sort the selected files by repository-relative path. Write one LF-terminated row per file with three tab-separated fields in order — the lowercase SHA-256 of the original bytes, their unwrapped standard Base64 encoding and the upstream path. Base64 preserves invalid encodings and original line endings.
3. Before updating the checksum, compare the third column line by line with the sorted upstream selection. For JSON, list the files under `test_parsing/`. For TOML, prefix every path in `tests/files-toml-1.1.0` with `tests/`, including expected JSON results. Check for missing, extra or duplicate paths and compare each decoded file byte for byte with the upstream original.
4. Update the [TSV checksum](../fixtures.ts) and [inventory counts](../fixtures.unit.test.ts). Review changes in expected behavior before adjusting the [JSON outcome totals](../conformance/json.ts) or [TOML outcome totals](../conformance/toml.ts). Run the compatibility checks below.

## Run the compatibility checks

From the repository root, run `bun test --preload ./test/helpers/unit-boundary-preload.ts ./test/structured-data/` for the focused tests. For the [supported Node.js versions](../../../docs/guides/testing.md#platform-requirements-and-verification-coverage), create a fresh directory under `examples/playground/`. Bundle the [test entry point](../run-conformance.ts) once with `bun build --target=node --format=esm test/structured-data/run-conformance.ts --outfile <directory>/conformance.mjs`. Run each Node.js binary against that file from the repository root. The bundle reads the pinned fixtures in place and prints a summary after all checks pass. Keep it outside `dist/`.
