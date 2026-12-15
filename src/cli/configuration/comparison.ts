import { comparisonKeys } from "../../configuration-schema.mjs";
import type { FileSource } from "./paths";
import type { ComparisonOffsets, PreferenceValue } from "./schema";
import type { Settings } from "./validation";

export type Layer = { source: FileSource | "cli"; values: Settings };
type List = Extract<PreferenceValue, unknown[]>;
type Comparison = Partial<
  Record<
    keyof ComparisonOffsets,
    {
      source: Layer["source"] | "combined";
      sourceSection?: "codex-bench";
      value: List;
    }
  >
>;

// Select the whole comparison before resolving individual axes. Only the CLI and
// a Preset can contribute together. A missing axis always inherits from Codex.
export function resolveComparison(layers: Layer[], preset: boolean, offsets: ComparisonOffsets) {
  const selected = layers.find(({ values }) =>
    comparisonKeys.some((key) => values["codex-bench"]?.[key] !== undefined),
  );
  const result: Comparison = {};
  if (!selected) return result;
  const insert =
    selected.source === "cli" && preset
      ? layers.find((layer) => layer.source === "explicit")?.values["codex-bench"]
      : undefined;
  for (const key of comparisonKeys) {
    const value = selected.values["codex-bench"]?.[key];
    const extra = insert?.[key];
    if (Array.isArray(extra)) {
      if (Array.isArray(value)) {
        const index = offsets[key] ?? 0;
        result[key] = {
          source: "combined",
          value: [...value.slice(0, index), ...extra, ...value.slice(index)],
        };
      } else {
        result[key] = { source: "explicit", sourceSection: "codex-bench", value: extra };
      }
    } else if (Array.isArray(value)) {
      result[key] =
        selected.source === "cli"
          ? { source: "cli", value }
          : { source: selected.source, sourceSection: "codex-bench", value };
    }
  }
  return result;
}
