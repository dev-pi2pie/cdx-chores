import { confirm } from "../../prompts/inquirer";
import { resolve } from "node:path";

import {
  prepareMarkdownPdfRender,
  type ResolvedMarkdownPdfRenderOutput,
} from "../../actions/markdown/to-pdf-service";
import { printLine } from "../../actions/shared";
import { CliError } from "../../errors";
import type { CliRuntime } from "../../types";
import type { InteractivePathPromptContext } from "../shared";
import type {
  MarkdownPdfGeneratedLifecycleHandlerOutcome,
  MarkdownPdfGeneratedLifecycleSelection,
} from "./codex-types";
import { createOwnedMarkdownPdfSession } from "./lifecycle";
import {
  bindPreparedMarkdownPdfGeneratedCandidate,
  writeBoundMarkdownPdfGeneratedCandidate,
  type BoundMarkdownPdfGeneratedMaterialization,
} from "./materialization";
import {
  assertPdfOutputDoesNotAliasMaterializedOutput,
  assertPdfOutputDoesNotCollide,
  isRecoverableGeneratedLifecycleBindError,
} from "./generated-lifecycle/guards";
import {
  promptArtifactDestination,
  promptGeneratedFinalRenderNextStep,
  promptGeneratedPdfOutput,
  renderGeneratedFinalReview,
  type PdfOutputOutcome,
} from "./generated-lifecycle/prompts";
import {
  executeDurableMaterializationAndRender,
  executeRenderWithRecovery,
  printRetainedSession,
  recoverRetainedSession,
  type DurableMaterializationWriteState,
  type GeneratedLifecycleOutcome,
} from "./generated-lifecycle/recovery";
import {
  compileMarkdownPdfRenderCodeHighlightChoice,
  promptMarkdownPdfRenderCodeHighlightChoice,
  type MarkdownPdfRenderCodeHighlightChoice,
} from "./render-code-highlighting";
import {
  compileMarkdownPdfRenderPageNumberChoice,
  promptMarkdownPdfRenderPageNumberChoice,
  type MarkdownPdfRenderPageNumberChoice,
} from "./render-page-numbers";

interface DurableGeneratedLifecycleResume extends DurableMaterializationWriteState {
  candidate: MarkdownPdfGeneratedLifecycleSelection["candidate"];
  materialization: Extract<BoundMarkdownPdfGeneratedMaterialization, { kind: "durable" }>;
  markdownInput: string;
  pdf: ResolvedMarkdownPdfRenderOutput;
  report: MarkdownPdfGeneratedLifecycleSelection["report"];
}

export interface MarkdownPdfGeneratedLifecycleSession {
  durableResume?: DurableGeneratedLifecycleResume;
}

export function createMarkdownPdfGeneratedLifecycleSession(): MarkdownPdfGeneratedLifecycleSession {
  return {};
}

function sameAcceptedCandidateIdentity(
  left: MarkdownPdfGeneratedLifecycleSelection["candidate"],
  right: MarkdownPdfGeneratedLifecycleSelection["candidate"],
): boolean {
  // Identity is intentional: regeneration must invalidate an otherwise equal candidate.
  return left.kind === right.kind && left.candidate === right.candidate;
}

function sameReport(
  left: MarkdownPdfGeneratedLifecycleSelection["report"],
  right: MarkdownPdfGeneratedLifecycleSelection["report"],
): boolean {
  return (
    left.kind === right.kind &&
    (left.kind !== "external" || (right.kind === "external" && left.path === right.path))
  );
}

function matchingDurableResume(
  session: MarkdownPdfGeneratedLifecycleSession,
  selection: MarkdownPdfGeneratedLifecycleSelection,
): DurableGeneratedLifecycleResume | undefined {
  const resume = session.durableResume;
  if (
    resume &&
    selection.lifecycle === "save-and-render" &&
    resume.markdownInput === selection.markdownInput &&
    sameAcceptedCandidateIdentity(resume.candidate, selection.candidate) &&
    sameReport(resume.report, selection.report)
  ) {
    return resume;
  }
  session.durableResume = undefined;
  return undefined;
}

async function materializeTemporaryAndRender(
  runtime: CliRuntime,
  selection: MarkdownPdfGeneratedLifecycleSelection,
  pdfOutput: ResolvedMarkdownPdfRenderOutput,
  materialization: BoundMarkdownPdfGeneratedMaterialization,
  codeHighlight?: boolean,
  pageNumbers?: boolean,
): Promise<GeneratedLifecycleOutcome> {
  assertPdfOutputDoesNotCollide(runtime, pdfOutput.outputPath, materialization, selection.report);
  await writeBoundMarkdownPdfGeneratedCandidate(materialization);
  await assertPdfOutputDoesNotAliasMaterializedOutput(
    runtime,
    pdfOutput.outputPath,
    materialization,
    selection.report,
  );
  const prepared = await prepareMarkdownPdfRender(runtime, {
    input: selection.markdownInput,
    ...materialization.rendererSource,
    ...(codeHighlight === undefined ? {} : { codeHighlight }),
    ...(pageNumbers === undefined ? {} : { pageNumbers }),
  });
  return await executeRenderWithRecovery(runtime, { ...pdfOutput, prepared }, materialization);
}

function toGeneratedLifecycleHandlerOutcome(
  outcome: GeneratedLifecycleOutcome,
  codeHighlight: MarkdownPdfRenderCodeHighlightChoice,
  pageNumbers: MarkdownPdfRenderPageNumberChoice,
): MarkdownPdfGeneratedLifecycleHandlerOutcome {
  return outcome === "review"
    ? { codeHighlight, kind: "review", pageNumbers }
    : { kind: "complete" };
}

async function promptGeneratedPdfOutputForMaterialization(
  runtime: CliRuntime,
  pathPromptContext: InteractivePathPromptContext,
  selection: MarkdownPdfGeneratedLifecycleSelection,
  materialization: BoundMarkdownPdfGeneratedMaterialization,
): Promise<PdfOutputOutcome> {
  while (true) {
    const pdf = await promptGeneratedPdfOutput(runtime, pathPromptContext, selection.markdownInput);
    if (pdf.kind !== "output") {
      return pdf;
    }
    try {
      await assertPdfOutputDoesNotAliasMaterializedOutput(
        runtime,
        pdf.output.outputPath,
        materialization,
        selection.report,
      );
      return pdf;
    } catch (error) {
      if (!isRecoverableGeneratedLifecycleBindError(error)) {
        throw error;
      }
      printLine(runtime.stderr, `Unable to prepare PDF output: ${error.message}`);
    }
  }
}

export async function handleMarkdownPdfGeneratedLifecycle(
  runtime: CliRuntime,
  pathPromptContext: InteractivePathPromptContext,
  selection: MarkdownPdfGeneratedLifecycleSelection,
  session: MarkdownPdfGeneratedLifecycleSession = createMarkdownPdfGeneratedLifecycleSession(),
): Promise<MarkdownPdfGeneratedLifecycleHandlerOutcome> {
  let codeHighlight = selection.codeHighlight;
  let pageNumbers = selection.pageNumbers;
  let resume = matchingDurableResume(session, selection);

  while (true) {
    const artifactDestination = resume
      ? undefined
      : selection.lifecycle === "save-and-render"
        ? await promptArtifactDestination(runtime, pathPromptContext, selection)
        : undefined;
    if (artifactDestination?.kind === "review") {
      return { codeHighlight, kind: "review", pageNumbers };
    }
    if (artifactDestination?.kind === "cancel") {
      session.durableResume = undefined;
      return { kind: "complete" };
    }
    const pdf = resume
      ? { kind: "output" as const, output: resume.pdf }
      : await promptGeneratedPdfOutput(runtime, pathPromptContext, selection.markdownInput);
    if (pdf.kind === "review") {
      return { codeHighlight, kind: "review", pageNumbers };
    }
    if (pdf.kind === "cancel") {
      session.durableResume = undefined;
      return { kind: "complete" };
    }
    let pdfOutput = pdf.output;

    let durable = resume?.materialization;
    if (!durable && artifactDestination?.kind === "destination") {
      try {
        const bound = await bindPreparedMarkdownPdfGeneratedCandidate(
          runtime,
          selection.candidate,
          {
            kind: "durable",
            output: artifactDestination.output,
            overwrite: artifactDestination.overwrite,
            report: selection.report,
          },
        );
        if (bound.kind !== "durable") {
          throw new TypeError("Expected durable Markdown PDF materialization.");
        }
        durable = bound;
        assertPdfOutputDoesNotCollide(runtime, pdfOutput.outputPath, durable, selection.report);
      } catch (error) {
        if (!isRecoverableGeneratedLifecycleBindError(error)) {
          throw error;
        }
        printLine(runtime.stderr, `Unable to prepare recipe output: ${error.message}`);
        continue;
      }
    } else if (
      selection.report.kind === "external" &&
      resolve(runtime.cwd, selection.report.path) === resolve(pdfOutput.outputPath)
    ) {
      printLine(runtime.stderr, "Unable to prepare output: PDF and report paths must differ.");
      continue;
    }

    while (true) {
      renderGeneratedFinalReview(
        runtime,
        selection,
        pdfOutput,
        durable,
        codeHighlight,
        pageNumbers,
      );
      if (!(await confirm({ message: "Render this PDF?", default: true }))) {
        const next = await promptGeneratedFinalRenderNextStep({
          durableRecipeWritten: resume?.isWritten === true,
        });
        if (next === "review") {
          return { codeHighlight, kind: "review", pageNumbers };
        }
        if (next === "cancel") {
          session.durableResume = undefined;
          return { kind: "complete" };
        }
        if (next === "change-code-highlighting") {
          const changed = await promptMarkdownPdfRenderCodeHighlightChoice(codeHighlight);
          if (changed === "cancel") {
            session.durableResume = undefined;
            return { kind: "complete" };
          }
          if (changed !== "back") {
            codeHighlight = changed;
          }
          continue;
        }
        if (next === "change-page-numbers") {
          const changed = await promptMarkdownPdfRenderPageNumberChoice(pageNumbers);
          if (changed === "cancel") {
            session.durableResume = undefined;
            return { kind: "complete" };
          }
          if (changed !== "back") {
            pageNumbers = changed;
          }
          continue;
        }
        if (resume?.isWritten && durable) {
          const changedPdf = await promptGeneratedPdfOutputForMaterialization(
            runtime,
            pathPromptContext,
            selection,
            durable,
          );
          if (changedPdf.kind === "review") {
            return { codeHighlight, kind: "review", pageNumbers };
          }
          if (changedPdf.kind === "cancel") {
            session.durableResume = undefined;
            return { kind: "complete" };
          }
          pdfOutput = changedPdf.output;
          resume.pdf = changedPdf.output;
          continue;
        }
        session.durableResume = undefined;
        resume = undefined;
        break;
      }

      const compiledCodeHighlight = compileMarkdownPdfRenderCodeHighlightChoice(codeHighlight);
      const compiledPageNumbers = compileMarkdownPdfRenderPageNumberChoice(pageNumbers);
      if (durable) {
        assertPdfOutputDoesNotCollide(runtime, pdfOutput.outputPath, durable, selection.report);
        const durableState: DurableGeneratedLifecycleResume = resume ?? {
          candidate: selection.candidate,
          materialization: durable,
          markdownInput: selection.markdownInput,
          pdf: pdfOutput,
          report: selection.report,
          isWritten: false,
        };
        const outcome = await executeDurableMaterializationAndRender(
          runtime,
          selection,
          pdfOutput,
          durable,
          durableState,
          compiledCodeHighlight,
          compiledPageNumbers,
        );
        session.durableResume =
          outcome === "review" && durableState.isWritten ? durableState : undefined;
        return toGeneratedLifecycleHandlerOutcome(outcome, codeHighlight, pageNumbers);
      }

      const temporarySession = await createOwnedMarkdownPdfSession();
      try {
        if (selection.report.kind === "with-artifact") {
          throw new CliError(
            "Temporary rendering cannot retain a Codex report with the temporary recipe.",
            { code: "INVALID_INPUT", exitCode: 2 },
          );
        }
        const temporary = await bindPreparedMarkdownPdfGeneratedCandidate(
          runtime,
          selection.candidate,
          { kind: "temporary", report: selection.report, session: temporarySession },
        );
        return toGeneratedLifecycleHandlerOutcome(
          await materializeTemporaryAndRender(
            runtime,
            selection,
            pdfOutput,
            temporary,
            compiledCodeHighlight,
            compiledPageNumbers,
          ),
          codeHighlight,
          pageNumbers,
        );
      } catch (error) {
        printLine(
          runtime.stderr,
          `Unable to materialize the temporary recipe: ${error instanceof Error ? error.message : String(error)}`,
        );
        printRetainedSession(runtime, temporarySession);
        const recovered = await recoverRetainedSession(runtime, temporarySession, false);
        return recovered === "retry"
          ? { kind: "complete" }
          : toGeneratedLifecycleHandlerOutcome(recovered, codeHighlight, pageNumbers);
      }
    }
  }
}
