import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Each SHA-256 covers the entire TSV, including paths, encoded bytes and row order.
// See fixtures/README.md for upstream sources and refresh instructions.
const inventorySha256 = {
  json: "60d82ec94528337d9a91f47f0c351dd1333b6cf38eb5326300c03e074ad15f5f",
  toml: "842aee9d3644d4d8d296c538385d969277d97c6f9624e030c2f3ccacc3fe3211",
};

function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function inventory(
  name: "json" | "toml",
  directory = new URL("./fixtures/", import.meta.url),
) {
  const bytes = readFileSync(new URL(name + ".tsv", directory));
  if (sha256(bytes) !== inventorySha256[name]) throw Error("Unexpected fixture inventory: " + name);
  return bytes;
}

export function* inputs(bytes: Uint8Array) {
  for (const row of Buffer.from(bytes).toString("utf8").trimEnd().split("\n")) {
    const [hash, encoded, path] = row.split("\t");
    if (!hash || encoded === undefined || !path) throw new Error("Malformed fixture inventory");
    const data = Buffer.from(encoded, "base64");
    if (sha256(data) !== hash) throw new Error(`Corrupt fixture: ${path}`);
    yield { path, data };
  }
}
