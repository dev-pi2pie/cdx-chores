import { confirm, select } from "../../prompts/inquirer";
import {
  type RenameInteractiveCodexFlags,
  type RenameInteractiveCodexScope,
  resolveCodexFlagsFromScope,
} from "../../rename-interactive-router";

export async function promptRenameCodexScope(
  fallbackAuto: RenameInteractiveCodexFlags,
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
  return resolveCodexFlagsFromScope({ scope, fallbackAuto });
}
