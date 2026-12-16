import { emitKeypressEvents } from "node:readline";
import figures from "@inquirer/figures";
import { select } from "@inquirer/prompts";
import type { Context as InquirerPromptContext } from "@inquirer/type";

import { getCliColors, getCliPalette, getCliPaletteAccent } from "../colors";
import { styleCliDiagnosticLabel } from "../diagnostic-color";
import { createKeypressParser } from "../tui";
import type { CliRuntime } from "../types";

type MenuChoice<Value extends string> = {
  name: string;
  value: Value;
  description?: string;
};

type SelectPromptContext = InquirerPromptContext;
const keypressEventReadyInputs = new WeakSet<NodeJS.ReadStream>();

export type MenuPresentation = Pick<CliRuntime, "colorEnabled" | "colorTheme" | "palette">;

export interface SelectInteractiveMenuChoiceOptions<Value extends string> {
  message: string;
  choices: readonly MenuChoice<Value>[];
  exitValue: Value;
  input: NodeJS.ReadStream;
  output: NodeJS.WritableStream;
  presentation?: MenuPresentation;
  preserveQueuedInput?: boolean;
  selectImpl?: (
    options: {
      message: string;
      choices: readonly MenuChoice<Value>[];
    },
    context?: SelectPromptContext,
  ) => Promise<Value>;
}

export function getMenuTheme(runtime: MenuPresentation, output: NodeJS.WritableStream) {
  const colors = getCliColors(runtime, output);
  const accent = getCliPaletteAccent(getCliPalette(runtime), colors);
  return {
    prefix: { idle: accent("?"), done: accent(figures.tick) },
    style: {
      answer: accent,
      description: accent,
      disabled: colors.dim,
      error: (text: string) => styleCliDiagnosticLabel(runtime, output, "error", `> ${text}`),
      highlight: accent,
      keysHelpTip: (keys: [string, string][]) =>
        keys
          .map(([key, action]) => `${colors.bold(key)} ${colors.dim(action)}`)
          .join(colors.dim(" • ")),
      message: colors.bold,
    },
  };
}

function isAbortPromptError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortPromptError";
}

function ensureKeypressEvents(input: NodeJS.ReadStream): void {
  if (keypressEventReadyInputs.has(input)) {
    return;
  }

  emitKeypressEvents(input);
  keypressEventReadyInputs.add(input);
}

export async function selectInteractiveMenuChoice<Value extends string>(
  options: SelectInteractiveMenuChoiceOptions<Value>,
): Promise<Value> {
  const controller = new AbortController();
  const keyParser = createKeypressParser({
    onEscapeAbort: () => {
      abortedByExitKey = true;
      controller.abort();
    },
  });
  const theme = options.presentation && getMenuTheme(options.presentation, options.output);
  const selectImpl =
    options.selectImpl ??
    ((promptOptions, context) => select<Value>({ ...promptOptions, theme }, context));
  const input = options.input;
  let abortedByExitKey = false;

  ensureKeypressEvents(input);

  const keypressHandler = (
    str: string | undefined,
    key: { ctrl?: boolean; meta?: boolean; shift?: boolean; name?: string } = {},
  ): void => {
    const parsed = keyParser.handle(str, key);
    if (parsed.kind !== "keypress") {
      return;
    }
  };

  input.on("keypress", keypressHandler);

  let resumeInput: NodeJS.Immediate | undefined;
  try {
    const answer = selectImpl(
      {
        message: options.message,
        choices: options.choices,
      },
      {
        input,
        output: options.output,
        signal: controller.signal,
      },
    );
    if (options.preserveQueuedInput && !options.selectImpl && input.isTTY) {
      // Inquirer installs the first TTY prompt's navigation handlers on the next
      // immediate. Leave invocation typeahead queued until those handlers exist.
      input.pause();
      resumeInput = setImmediate(() => input.resume());
    }
    return await answer;
  } catch (error) {
    if (abortedByExitKey && isAbortPromptError(error)) {
      return options.exitValue;
    }
    throw error;
  } finally {
    if (resumeInput) clearImmediate(resumeInput);
    input.off("keypress", keypressHandler);
    keyParser.dispose();
  }
}
