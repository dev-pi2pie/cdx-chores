import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export function sha256(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function inventory(name: "json" | "toml") {
  return readFileSync(new URL(`./fixtures/${name}.tsv`, import.meta.url));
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
