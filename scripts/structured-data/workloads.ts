import type { Format, ParserLimits } from "../../src/structured-data";

export type Workload = {
  name: string;
  format: Format;
  text: string;
  limit?: keyof ParserLimits;
  endLine?: number;
};

function cases(count: number) {
  const pairs = Array.from({ length: count }, (_, i) => "model-" + i + "=fast");
  return { "codex-bench": { case: pairs, runs: 3 } };
}

export function* workloads(): Generator<Workload> {
  yield {
    name: "ordinary",
    format: "toml",
    text: '[interactive]\ncodex-speed = "fast"\ncodex-timeout = "60s"\n[codex-bench]\ncase = ["Model-A=Inherit", "Model-B=FAST"]\nruns = 3\n',
  };
  for (const count of [1000, 10000]) {
    yield { name: "cases-" + count, format: "json", text: JSON.stringify(cases(count), null, 2) };
  }
  yield {
    name: "repeated-prefix",
    format: "toml",
    text: Array.from({ length: 10000 }, (_, i) => "a.b.c.d.e.f.g.h.key" + i + "=0\n").join(""),
  };
  yield { name: "long-path", format: "toml", text: "x.".repeat(100000) + "v=1", limit: "depth" };
  yield {
    name: "long-integer",
    format: "json",
    text: "9".repeat(100000),
    limit: "numericTokenLength",
  };
  // Include the BOM in the wire size. The CLI loader owns byte enforcement.
  const payload = "\ufeff" + JSON.stringify(cases(40000));
  // A root array and 65,535 empty objects exhaust the node budget. Use
  // the remaining bytes for line breaks to exercise position indexing.
  const objects = "\ufeff[" + "{},".repeat(65534) + "{}]";
  const breaks = 1048576 - Buffer.byteLength(objects);
  yield {
    name: "combined",
    format: "json",
    text: objects + "\n".repeat(breaks),
    endLine: breaks + 1,
  };
  for (const delta of [-1, 0, 1]) {
    const depth = 32 + delta,
      nodes = 65536 + delta,
      digits = 256 + delta,
      bytes = 1048576 + delta;
    yield {
      name: "depth-" + depth,
      format: "json",
      text: "[".repeat(depth) + "]".repeat(depth),
      limit: delta > 0 ? "depth" : undefined,
    };
    yield {
      name: "nodes-" + nodes,
      format: "json",
      text: "[" + "{},".repeat(nodes - 2) + "{}]",
      limit: delta > 0 ? "nodes" : undefined,
    };
    yield {
      name: "digits-" + digits,
      format: "toml",
      text: "n=" + "9".repeat(digits),
      limit: delta > 0 ? "numericTokenLength" : undefined,
    };
    yield {
      name: "bytes-" + bytes,
      format: "json",
      text: payload + " ".repeat(bytes - Buffer.byteLength(payload)),
    };
  }
}
