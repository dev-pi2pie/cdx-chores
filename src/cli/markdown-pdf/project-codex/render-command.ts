import { commandPathArgument } from "../../terminal-text";
import type { CliRuntime } from "../../types";
import { publicPathFromCwd, shellQuote } from "../codex-path-display";
import type {
  MarkdownPdfProjectCodexOutputPlan,
  NormalizedMdPdfProjectCodexCommandState,
} from "./types";

export interface MarkdownPdfProjectCodexRenderCommand {
  executable: "cdx-chores";
  args: string[];
  display: string;
}

function publicInputPath(runtime: CliRuntime, inputPath: string | undefined): string {
  return publicPathFromCwd({ path: inputPath, placeholder: "<input.md>", runtime });
}

function publicProjectBundlePath(input: {
  outputPlan: MarkdownPdfProjectCodexOutputPlan;
  runtime: CliRuntime;
}): string {
  return publicPathFromCwd({
    path: input.outputPlan.outputDirectory,
    placeholder: "<project-bundle>",
    runtime: input.runtime,
  });
}

export function createMdPdfProjectCodexRenderCommand(input: {
  outputPlan: MarkdownPdfProjectCodexOutputPlan;
  runtime: CliRuntime;
  state: NormalizedMdPdfProjectCodexCommandState;
}): MarkdownPdfProjectCodexRenderCommand {
  const source = publicInputPath(input.runtime, input.state.inputPath);
  const bundle = publicProjectBundlePath(input);
  const args = (inputPath: string, bundlePath: string) => [
    "md",
    "to-pdf",
    "--input",
    inputPath,
    "--bundle",
    bundlePath,
    "--output",
    "<output.pdf>",
  ];
  const displayArgs = args(commandPathArgument(source), commandPathArgument(bundle));
  return {
    executable: "cdx-chores",
    args: args(source, bundle),
    display: ["cdx-chores", ...displayArgs.map(shellQuote)].join(" "),
  };
}
