import { expect, test } from "bun:test";
import { inputs, inventory, sha256 } from "./fixtures";

for (const [name, size, digest] of [
  ["json", 318, "60d82ec94528337d9a91f47f0c351dd1333b6cf38eb5326300c03e074ad15f5f"],
  ["toml", 895, "842aee9d3644d4d8d296c538385d969277d97c6f9624e030c2f3ccacc3fe3211"],
] as const) {
  test(`${name} fixture inventory has the pinned paths and bytes`, () => {
    const bytes = inventory(name);
    expect(sha256(bytes)).toBe(digest);
    const paths = new Set(Array.from(inputs(bytes), (entry) => entry.path));
    expect(paths.size).toBe(size);
  });
}
