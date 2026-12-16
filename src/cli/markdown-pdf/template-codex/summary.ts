import { printLine } from "../../actions/shared";
import { formatPathForDisplay, pathForCommand } from "../../path-utils";
import { displayShellCommand } from "../../terminal-text";
import type { CliRuntime } from "../../types";
import { createMdPdfTemplateCodexRenderCommand } from "./render-command";
import type {
  MarkdownPdfTemplateCodexOutputPlan,
  MarkdownPdfTemplateCodexSynthesisResult,
  MdPdfTemplateCodexSignalCollection,
  NormalizedMdPdfTemplateCodexCommandState,
} from "./types";

function renderFollowUpRenderCommand(input: {
  outputPlan: MarkdownPdfTemplateCodexOutputPlan;
  runtime: CliRuntime;
  state: NormalizedMdPdfTemplateCodexCommandState;
  synthesis: MarkdownPdfTemplateCodexSynthesisResult;
}): string | undefined {
  if (input.synthesis.decisionMode === "no-usable-template") {
    return undefined;
  }
  const inputPath = input.state.inputPath
    ? pathForCommand(input.runtime, input.state.inputPath)
    : "<input.md>";
  return createMdPdfTemplateCodexRenderCommand({
    bundlePath: pathForCommand(input.runtime, input.outputPlan.outputDirectory),
    inputPath,
    ...(input.state.baseProfilePath
      ? { profilePath: pathForCommand(input.runtime, input.state.baseProfilePath) }
      : {}),
  });
}

export function printMdPdfTemplateCodexSummary(
  runtime: CliRuntime,
  input: {
    outputPlan: MarkdownPdfTemplateCodexOutputPlan;
    signals: MdPdfTemplateCodexSignalCollection;
    state: NormalizedMdPdfTemplateCodexCommandState;
    synthesis: MarkdownPdfTemplateCodexSynthesisResult;
  },
): void {
  const noUsableTemplate = input.synthesis.decisionMode === "no-usable-template";
  printLine(runtime.stdout, `Signal mode: ${input.signals.signalMode}`);
  printLine(runtime.stdout, `Decision mode: ${input.synthesis.decisionMode}`);
  if (noUsableTemplate) {
    if (input.outputPlan.report) {
      printLine(
        runtime.stdout,
        `Codex report: ${formatPathForDisplay(runtime, input.outputPlan.report.path)}`,
      );
    }
    if (input.synthesis.fallbackReason) {
      printLine(runtime.stdout, `Fallback reason: ${input.synthesis.fallbackReason}`);
    }
    for (const direction of input.synthesis.unsupportedDirections ?? []) {
      printLine(runtime.stdout, `Unsupported direction: ${direction}`);
    }
    if (input.state.dryRun) {
      printLine(runtime.stdout, "Dry run only. No template bundle files were written.");
    }
    return;
  }
  printLine(runtime.stdout, `Template family: ${input.synthesis.templateFamily}`);
  printLine(
    runtime.stdout,
    `Recipe preset: ${input.synthesis.slots.recipePreset.preset} (${input.synthesis.slots.recipePreset.source})`,
  );
  if (input.synthesis.slots.cover.enabled) {
    printLine(runtime.stdout, `Cover composition: ${input.synthesis.slots.cover.composition}`);
    printLine(runtime.stdout, `Cover byline: ${input.synthesis.slots.cover.byline}`);
    printLine(runtime.stdout, `Cover text align: ${input.synthesis.slots.cover.textAlign}`);
    printLine(
      runtime.stdout,
      `Cover image fit: ${input.synthesis.slots.cover.imageFit ?? "contain"}`,
    );
    printLine(runtime.stdout, `Cover media scale: ${input.synthesis.slots.cover.mediaScale}`);
  }
  printLine(runtime.stdout, `Template bundle: ${input.outputPlan.bundleId}`);
  printLine(
    runtime.stdout,
    `Output directory: ${formatPathForDisplay(runtime, input.outputPlan.outputDirectory)}`,
  );
  printLine(runtime.stdout, `Template HTML: ${input.outputPlan.templateHtml.bundlePath}`);
  printLine(runtime.stdout, `Stylesheet: ${input.outputPlan.styleCss.bundlePath}`);
  printLine(runtime.stdout, `Managed assets: ${input.synthesis.managedAssets.length}`);
  if (input.outputPlan.report) {
    printLine(
      runtime.stdout,
      `Codex report: ${formatPathForDisplay(runtime, input.outputPlan.report.path)}`,
    );
  }
  if (input.synthesis.fallbackReason) {
    printLine(runtime.stdout, `Fallback reason: ${input.synthesis.fallbackReason}`);
  }
  for (const direction of input.synthesis.unsupportedDirections ?? []) {
    printLine(runtime.stdout, `Unsupported direction: ${direction}`);
  }
  const followUpCommand = renderFollowUpRenderCommand({ ...input, runtime });
  if (followUpCommand) {
    printLine(
      runtime.stdout,
      `Follow-up render: ${displayShellCommand(runtime.platform, followUpCommand)}`,
    );
  }
  if (input.state.dryRun) {
    printLine(runtime.stdout, "Dry run only. No template bundle files were written.");
  }
}
