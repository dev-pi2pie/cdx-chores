import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const [, , bundle, mode, inputFormat] = process.argv;
const parser = await import(pathToFileURL(bundle).href);
const { decodeStructuredData, parseStructuredData, createPositionLookup } = parser;

function sample(format, baseline) {
  const bytes = readFileSync(0);
  const start = process.hrtime.bigint();
  const decoded = baseline ? undefined : decodeStructuredData(bytes);
  const middle = process.hrtime.bigint();
  const result = decoded?.ok ? parseStructuredData(decoded.text, format) : undefined;
  const end = process.hrtime.bigint();
  const peakKiB = process.resourceUsage().maxRSS;
  const beforeLookup = process.hrtime.bigint();
  const endPosition = decoded?.ok
    ? createPositionLookup(decoded.text)(decoded.text.length)
    : undefined;
  const lookupMs = Number(process.hrtime.bigint() - beforeLookup) / 1e6;
  const lookupPeakKiB = process.resourceUsage().maxRSS;
  return {
    bytes: bytes.byteLength,
    decodeMs: Number(middle - start) / 1e6,
    parseMs: Number(end - middle) / 1e6,
    peakKiB,
    lookupMs,
    lookupPeakKiB,
    endPosition,
    outcome: baseline
      ? "baseline"
      : result?.ok
        ? "ok"
        : result?.diagnostic.code === "limit"
          ? result.diagnostic.limit
          : "unexpected",
  };
}

console.log(JSON.stringify(sample(inputFormat, mode === "baseline")));
