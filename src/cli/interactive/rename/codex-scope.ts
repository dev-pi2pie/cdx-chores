import { confirm, select } from "@inquirer/prompts";
import type { CodexExecutionOptions } from "../../../utils/codex-execution";
import {
  type RenameInteractiveCodexFlags,
  type RenameInteractiveCodexScope,
  resolveCodexFlagsFromScope,
} from "../../rename-interactive-router";
import type { CliRuntime } from "../../types";
import { showInteractiveRetention } from "../session-retention";

export async function promptRenameCodexScope(
  runtime: CliRuntime,
  execution: CodexExecutionOptions,
  eligible: RenameInteractiveCodexFlags,
  autoDescription: string,
): Promise<RenameInteractiveCodexFlags> {
  const enabled = await confirm({
    message: "Enable Codex assistant when eligible?",
    default: false,
  });
  if (!enabled) return { codexImages: false, codexDocs: false };

  const scope = await select<RenameInteractiveCodexScope>({
    message: "Codex assistant scope",
    choices: [
      { name: "auto", value: "auto", description: autoDescription },
      { name: "images", value: "images", description: "Enable only image analyzer" },
      { name: "docs", value: "docs", description: "Enable only document analyzer" },
    ],
    default: "auto",
  });
  const flags = resolveCodexFlagsFromScope({ scope, fallbackAuto: eligible });
  if ((eligible.codexImages && flags.codexImages) || (eligible.codexDocs && flags.codexDocs)) {
    showInteractiveRetention(runtime, execution);
  }
  return flags;
}
