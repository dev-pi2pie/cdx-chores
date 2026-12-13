# Structured data test inputs

Use the following test data offline. The MIT notices accompany each corpus. No upstream parser or executable is included.

| Inventory            | Revision                                                                                                     | Selection                                                                                                                                                                             | Notice              |
| -------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| [json.tsv](json.tsv) | [JSONTestSuite 1ef36fa0](https://github.com/nst/JSONTestSuite/tree/1ef36fa01286573e846ac449e8683f8833c5b26a) | 318 files under `test_parsing/`                                                                                                                                                       | [MIT](json-LICENSE) |
| [toml.tsv](toml.tsv) | [toml-test v2.2.0](https://github.com/toml-lang/toml-test/tree/ce08da1ddb075d1c7596d663c7fcba9a2ae02c5c)     | 895 files from the [TOML 1.1.0 manifest](https://github.com/toml-lang/toml-test/blob/ce08da1ddb075d1c7596d663c7fcba9a2ae02c5c/tests/files-toml-1.1.0), including 214 expected results | [MIT](toml-LICENSE) |

To refresh, review the new revision, manifest and redistribution terms. Sort selected files by repository-relative path. Write one LF-terminated row per file with three tab-separated fields. Start with the lowercase SHA-256 of the original bytes, then their unwrapped standard Base64 encoding, then the upstream path including `test_parsing/` or `tests/`. This protects invalid encodings and original line endings from checkout and formatting changes.

Compare decoded inputs byte for byte with the selected upstream files, update the inventory hashes and [case counts](../fixtures.unit.test.ts) and run the parser tests. Review changes in expected behavior separately.

## Run the compatibility checks

From the repository root, run `bun test --preload ./test/helpers/unit-boundary-preload.ts ./test/structured-data/` for the focused tests. For the [supported Node.js versions](../../../docs/guides/testing.md#platform-requirements-and-verification-coverage), create a fresh directory under `examples/playground/`. Bundle the [test entry point](../run-conformance.ts) once with `bun build --target=node --format=esm test/structured-data/run-conformance.ts --outfile <directory>/conformance.mjs`. Run each Node.js binary against that file from the repository root. The bundle reads the pinned fixtures in place and prints a summary after all checks pass. Keep it outside `dist/`.

The TOML [manifest checksum](../conformance/toml.ts) covers the pinned upstream paths prefixed with `tests/`, sorted and joined with LF without a final newline. The [inventory checksums](../fixtures.ts) also cover the bytes and row order. Update both when changing the selection.
