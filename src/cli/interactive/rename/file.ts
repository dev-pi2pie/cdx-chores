import { confirm, input } from "../../prompts/inquirer";
import { resolveCodexExecution, type CodexExecutionOptions } from "../../../utils/codex-execution";

import { actionRenameApply, actionRenameFile } from "../../actions";
import { promptRequiredPathWithConfig } from "../../prompts/path";
import { resolveAutoCodexFlagsForFilePath } from "../../rename-interactive-router";
import type { CliRuntime } from "../../types";
import { promptRenamePatternConfig } from "./pattern";
import { promptRenameCodexScope } from "./codex-scope";
import { createRetentionNotice } from "../session-retention";
import type { InteractivePathPromptContext } from "../shared";

export async function handleRenameFileInteractiveAction(
  runtime: CliRuntime,
  pathPromptContext: InteractivePathPromptContext,
  codexTimeoutMs: number,
  codexExecution?: CodexExecutionOptions,
): Promise<void> {
  const execution = resolveCodexExecution(codexExecution);
  const path = await promptRequiredPathWithConfig("Target file", {
    kind: "file",
    ...pathPromptContext,
  });
  const patternConfig = await promptRenamePatternConfig({
    includeSerialScope: false,
    pathPromptContext,
  });
  const prefix = patternConfig.usesPrefix
    ? await input({
        message: "Filename prefix (optional)",
        default: "",
      })
    : undefined;
  const dryRun = await confirm({ message: "Dry run only?", default: true });
  const codexFlags = await promptRenameCodexScope(
    resolveAutoCodexFlagsForFilePath(path),
    "Route based on selected file extension and supported analyzers",
  );
  const result = await actionRenameFile(runtime, {
    path,
    prefix,
    pattern: patternConfig.pattern,
    serialOrder: patternConfig.serialOrder,
    serialStart: patternConfig.serialStart,
    serialWidth: patternConfig.serialWidth,
    serialScope: "global",
    dryRun,
    codexImages: codexFlags.codexImages,
    codexDocs: codexFlags.codexDocs,
    codexTimeoutMs,
    codexExecution: execution,
    beforeCodexAnalysis: createRetentionNotice(runtime, execution),
  });

  if (!dryRun || !result.changed) {
    return;
  }

  const applyNow = await confirm({ message: "Apply this rename now?", default: false });
  if (applyNow && result.planCsvPath) {
    const autoClean = await confirm({
      message: "Auto-clean plan CSV after apply?",
      default: true,
    });
    await actionRenameApply(runtime, { csv: result.planCsvPath, autoClean });
  }
}
