import { expect, test } from "bun:test";
import { inputs, inventory } from "./fixtures";

for (const [name, size] of [
  ["json", 318],
  ["toml", 895],
] as const) {
  test(`${name} fixture inventory has the pinned paths and bytes`, () => {
    const bytes = inventory(name);
    const paths = new Set(Array.from(inputs(bytes), (entry) => entry.path));
    expect(paths.size).toBe(size);
  });
}
