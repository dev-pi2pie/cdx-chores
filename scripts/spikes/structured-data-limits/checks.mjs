import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

// Exercise the production call shape on every runtime. Keep expectations
// independent of the internal constants and raise only one resource at a time.
const maxima = { depth: 32, nodes: 65536, numericTokenLength: 256 };

function checkLimits({ parseStructuredData, decodeStructuredData }) {
  function boundary(format, text, limit, count, start, end = start + 1) {
    const result = parseStructuredData(text, format);
    const maximum = maxima[limit];
    if (count > maximum) {
      assert.deepEqual(result, {
        ok: false,
        diagnostic: { code: "limit", limit, maximum, at: { start, end } },
      });
    } else {
      assert(result.ok, format + " " + limit + " " + count);
    }
    return result;
  }

  function checkDefaults() {
    for (const delta of [-1, 0, 1]) {
      const depth = maxima.depth + delta;
      const nodes = maxima.nodes + delta;
      const length = maxima.numericTokenLength + delta;
      for (const format of ["json", "jsonc", "toml"]) {
        const prefix = format === "toml" ? "v=" : format === "jsonc" ? "/*x*/" : "";
        const root = format === "toml" ? 1 : 0;
        const levels = depth - root;
        const nested = prefix + "[".repeat(levels) + "]".repeat(levels);
        boundary(format, nested, "depth", depth, prefix.length + levels - 1);
        const elements = nodes - root - 1;
        const list = prefix + "[" + "0,".repeat(elements - 1) + "0]";
        const last = list.length - 2;
        const doc = boundary(format, list, "nodes", nodes, last);
        if (doc.ok) {
          const path = format === "toml" ? ["v", elements - 1] : [elements - 1];
          assert.deepEqual(doc.origin(path)?.value, { start: last, end: last + 1 });
        }
        const number =
          format === "toml" ? "0x" + "f".repeat(length - 2) : "-" + "9".repeat(length - 1);
        const numeric = boundary(
          format,
          prefix + number,
          "numericTokenLength",
          length,
          prefix.length,
          prefix.length + length,
        );
        if (numeric.ok) {
          const path = format === "toml" ? ["v"] : [];
          const value = format === "toml" ? numeric.value.v : numeric.value;
          assert.equal(value, BigInt(number));
          assert.deepEqual(numeric.origin(path)?.value, {
            start: prefix.length,
            end: prefix.length + length,
          });
          assert.equal(numeric.origin(path)?.kind, "integer");
        }
      }
      const dotted = "a.".repeat(depth - 1) + "v=0";
      boundary("toml", dotted, "depth", depth, (depth - 2) * 2);
      // A byte cap is a loader decision. Both sides must decode and parse in memory.
      for (const bom of ["", "\ufeff"]) {
        const size = 1048576 + delta;
        const bytes = Buffer.from(bom + "{}" + " ".repeat(size - 2 - Buffer.byteLength(bom)));
        assert.equal(bytes.byteLength, size);
        const decoded = decodeStructuredData(bytes);
        assert(decoded.ok);
        assert.equal(decoded.text.length, size - Buffer.byteLength(bom));
        assert(parseStructuredData(decoded.text, "json").ok);
      }
    }
  }

  // Keep large synthetic inputs out of routine tests. Exercise both early
  // rejection and successful iterative parsing above the native stack depth.
  function checkDeepInputs() {
    const limits = { depth: 4, nodes: 5, numericTokenLength: 1 };
    for (const [format, text, start] of [
      ["json", "[".repeat(100000), 4],
      ["toml", "a.".repeat(12000) + "z=1", 6],
    ]) {
      assert.deepEqual(parseStructuredData(text, format, limits), {
        ok: false,
        diagnostic: { code: "limit", limit: "depth", maximum: 4, at: { start, end: start + 1 } },
      });
    }
    const depth = 12000;
    const arrays = "[".repeat(depth) + "]".repeat(depth);
    for (const format of ["json", "jsonc", "toml"]) {
      const prefix = format === "toml" ? "v=" : "";
      const result = parseStructuredData(prefix + arrays, format, {
        ...limits,
        depth: depth + 1,
        nodes: depth + 1,
      });
      assert(result.ok, format);
    }
  }

  checkDefaults();
  checkDeepInputs();
}

checkLimits(await import(pathToFileURL(process.argv[2]).href));
